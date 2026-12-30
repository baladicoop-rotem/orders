// Distribution day (spec 4.8, 5): the round's order sheet (behind the
// labels, the pickup list, the admin summary and the group's secret-link
// summary), the orderers to add to the week's WhatsApp group, and the
// prepared group messages. The host's address leaves the system only in the
// host's own pickup message.
import { randomBytes } from "crypto";
import { sql, getTemplate } from "./db";
import { dateKey } from "./types";
import { balanceLine, fillTemplate } from "./domain";
import { getIntakeRows } from "./accounts";
import { getRoundHost } from "./purchasing";
import { formatPickupDate, siteUrl } from "./format";

export type SheetItem = { name: string; quantity: number; supplied: number | null; unitPrice: number };
export type SheetRow = {
  orderId: number;
  orderNumber: number;
  customerId: number;
  name: string;
  phone: string;
  notes: string;
  items: SheetItem[];
  /** The order after shortages. */
  orderNet: number;
  /** Balance before this order (+ credit, - debt). */
  prevBalance: number;
  /** "לתשלום" X, or "זכות מעודכנת" X, after this order. */
  balance: { label: "לתשלום" | "זכות מעודכנת"; amount: number };
};

export async function roundHeader(roundId: number) {
  const rows = await sql`
    SELECT r.id, r.pickup_date, r.pickup_hours, r.status, r.summary_token, r.whatsapp_group_link,
           COALESCE((SELECT string_agg(s.name, ' / ') FROM round_suppliers rs JOIN suppliers s ON s.id = rs.supplier_id
                     WHERE rs.round_id = r.id), '') AS suppliers
    FROM rounds r WHERE r.id = ${roundId}`;
  const r = rows[0];
  if (!r) return null;
  // Rounds created before tokens existed get one the first time it's needed.
  if (!r.summary_token) {
    const t = await sql`
      UPDATE rounds SET summary_token = ${randomBytes(18).toString("hex")}
      WHERE id = ${roundId} AND summary_token = '' RETURNING summary_token`;
    r.summary_token = t[0]?.summary_token ?? (await sql`SELECT summary_token FROM rounds WHERE id = ${roundId}`)[0].summary_token;
  }
  return {
    id: r.id as number,
    pickupDate: dateKey(r.pickup_date),
    pickupHours: (r.pickup_hours as string) || "",
    status: r.status as string,
    summaryToken: r.summary_token as string,
    groupLink: (r.whatsapp_group_link as string) || "",
    suppliers: r.suppliers as string,
  };
}

/** Every order of the round with its lines and balance, in Hebrew name order. */
export async function getRoundSheet(roundId: number): Promise<SheetRow[]> {
  const [intake, items, notes] = await Promise.all([
    getIntakeRows(roundId),
    sql`
      SELECT i.order_id, i.product_name_he, i.quantity, i.supplied_quantity, i.unit_price
      FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.round_id = ${roundId} ORDER BY i.id`,
    sql`SELECT id, notes FROM orders WHERE round_id = ${roundId}`,
  ]);
  const noteOf = new Map(notes.map((n) => [n.id as number, (n.notes as string) || ""]));
  return intake.map((r) => ({
    orderId: r.orderId,
    orderNumber: r.orderNumber,
    customerId: r.customerId,
    name: r.name,
    phone: r.phone,
    notes: noteOf.get(r.orderId) ?? "",
    items: items
      .filter((i) => i.order_id === r.orderId)
      .map((i) => ({
        name: i.product_name_he as string,
        quantity: i.quantity as number,
        supplied: (i.supplied_quantity as number) ?? null,
        unitPrice: Number(i.unit_price),
      })),
    orderNet: r.orderNet,
    prevBalance: r.prevBalance,
    balance: balanceLine(r.prevBalance - r.orderNet),
  }));
}

/** The group's read-only summary: the round behind a secret token, unless locked. */
export async function roundByToken(token: string) {
  if (!token || token.length < 16) return null;
  const rows = await sql`SELECT id, status FROM rounds WHERE summary_token = ${token}`;
  if (!rows.length || rows[0].status === "locked") return null;
  return rows[0].id as number;
}

export const summaryUrl = (token: string) => `${siteUrl()}/summary/${token}`;

export type Orderer = { name: string; phone: string; firstTime: boolean };

/** This round's orderers, to add to the week's group; first-timers flagged. */
export async function getOrderers(roundId: number): Promise<Orderer[]> {
  const rows = await sql`
    SELECT c.name, COALESCE(NULLIF(o.phone, ''), c.phone) AS phone,
           NOT EXISTS (SELECT 1 FROM orders x JOIN rounds xr ON xr.id = x.round_id
                       WHERE x.customer_id = o.customer_id AND xr.pickup_date < r.pickup_date) AS first_time
    FROM orders o JOIN customers c ON c.id = o.customer_id JOIN rounds r ON r.id = o.round_id
    WHERE o.round_id = ${roundId}`;
  return rows
    .map((r) => ({ name: r.name as string, phone: (r.phone as string) || "", firstTime: Boolean(r.first_time) }))
    .sort((a, b) => Number(b.firstTime) - Number(a.firstTime) || a.name.localeCompare(b.name, "he"));
}

/**
 * The host's "baskets are ready" message for the week's group (spec 4.8):
 * address, hours, bags and cash, the summary link. The only place the host's
 * address goes out; the host can edit it before sending.
 */
export async function hostMessage(roundId: number): Promise<string> {
  const [h, host, t] = await Promise.all([roundHeader(roundId), getRoundHost(roundId), getTemplate("msg_host_group")]);
  if (!h) return "";
  return fillTemplate(t, {
    תאריך: formatPickupDate(h.pickupDate),
    שעות: h.pickupHours,
    כתובת: host?.address,
    מארח: host ? `${host.name}${host.phone ? ` (${host.phone})` : ""}` : "",
    קישור_סיכום: summaryUrl(h.summaryToken),
  });
}

/** The admin's morning message for the distribution group (spec 6). */
export async function morningMessage(roundId: number): Promise<string> {
  const [h, t, transporter] = await Promise.all([
    roundHeader(roundId),
    getTemplate("msg_morning_group"),
    sql`SELECT c.name FROM duty_slots s JOIN customers c ON c.id = s.customer_id WHERE s.round_id = ${roundId} AND s.kind = 'transport'`,
  ]);
  if (!h) return "";
  return fillTemplate(t, {
    תאריך: formatPickupDate(h.pickupDate),
    שעות: h.pickupHours,
    מוביל: transporter[0]?.name,
    קישור_סיכום: summaryUrl(h.summaryToken),
  });
}
