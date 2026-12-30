// Round accounts (spec 4.4): cash intake on pickup day and shortages. Both
// stay editable until an admin locks the round ("הסבב עודכן"); after that a
// late fix is a manual ledger entry on the customer card. Shared by the
// admin screens and the duty host's screen (spec 4.9).
import { sql } from "./db";
import { syncOrderTotals } from "./orders";
import { dateKey } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;

export type IntakeRow = {
  orderId: number;
  orderNumber: number;
  customerId: number;
  name: string;
  phone: string;
  /** What this order costs after shortages: total - shortage credit. */
  orderNet: number;
  /** Balance from everything not tied to this order (+ credit, - debt). */
  prevBalance: number;
  /** Cash to collect before anything is entered: max(0, orderNet - prevBalance). */
  due: number;
  paid: number;
  discount: number;
};

export async function roundInfo(roundId: number) {
  const rows = await sql`SELECT id, pickup_date, status FROM rounds WHERE id = ${roundId}`;
  if (!rows.length) return null;
  return { id: roundId, pickupDate: dateKey(rows[0].pickup_date), status: rows[0].status as string };
}

export async function getIntakeRows(roundId: number): Promise<IntakeRow[]> {
  const rows = await sql`
    SELECT o.id, o.order_number, o.customer_id, o.customer_name, o.phone,
           COALESCE(SUM(t.amount) FILTER (WHERE t.order_id = o.id AND t.type IN ('order_charge', 'shortage_credit')), 0) AS net,
           COALESCE(SUM(t.amount) FILTER (WHERE t.order_id = o.id AND t.type = 'payment'), 0) AS paid,
           COALESCE(SUM(t.amount) FILTER (WHERE t.order_id = o.id AND t.type = 'discount'), 0) AS discount,
           COALESCE(SUM(t.amount) FILTER (WHERE t.order_id IS DISTINCT FROM o.id), 0) AS prev
    FROM orders o
    LEFT JOIN customer_transactions t ON t.customer_id = o.customer_id
    WHERE o.round_id = ${roundId}
    GROUP BY o.id`;
  rows.sort((a, b) => String(a.customer_name).localeCompare(String(b.customer_name), "he"));
  return rows.map((r) => {
    const orderNet = r2(-Number(r.net));
    const prevBalance = r2(Number(r.prev));
    return {
      orderId: r.id,
      orderNumber: r.order_number,
      customerId: r.customer_id,
      name: r.customer_name,
      phone: r.phone,
      orderNet,
      prevBalance,
      due: Math.max(0, r2(orderNet - prevBalance)),
      paid: Number(r.paid),
      discount: Number(r.discount),
    };
  });
}

/**
 * Saves cash received and discounts per order: one 'payment' and one
 * 'discount' row per order, so saving again updates instead of adding.
 * A zero removes the row. Cash goes into the wallet (spec 4.12).
 */
export async function saveIntake(
  roundId: number,
  entries: { orderId: number; paid: number; discount: number }[],
  actor: string,
): Promise<string | null> {
  const round = await roundInfo(roundId);
  if (!round) return "הסבב לא נמצא";
  if (round.status === "locked") return "הסבב נעול. תיקון נעשה בתנועה ידנית בכרטיס הלקוח.";
  const orders = await sql`SELECT id, customer_id FROM orders WHERE round_id = ${roundId}`;
  const owner = new Map(orders.map((o) => [o.id as number, o.customer_id as number]));
  const queries = [];
  for (const e of entries) {
    const customerId = owner.get(e.orderId);
    if (!customerId) return "הזמנה לא שייכת לסבב";
    for (const [type, raw] of [["payment", e.paid], ["discount", e.discount]] as const) {
      const amount = r2(Number(raw) || 0);
      if (amount < 0) return "סכום שלילי אינו אפשרי";
      queries.push(
        amount > 0
          ? sql`
              INSERT INTO customer_transactions (customer_id, round_id, order_id, type, amount, into_wallet, created_by)
              VALUES (${customerId}, ${roundId}, ${e.orderId}, ${type}, ${amount}, ${type === "payment"}, ${actor})
              ON CONFLICT (order_id, type)
                WHERE order_id IS NOT NULL AND type IN ('order_charge', 'shortage_credit', 'payment', 'discount')
              DO UPDATE SET amount = EXCLUDED.amount, created_by = EXCLUDED.created_by, updated_at = NOW()`
          : sql`DELETE FROM customer_transactions WHERE order_id = ${e.orderId} AND type = ${type}`,
      );
    }
  }
  if (queries.length) await sql.transaction(queries);
  return null;
}

export type ShortageLine = {
  itemId: number;
  orderId: number;
  orderNumber: number;
  customerName: string;
  quantity: number;
  suppliedQuantity: number | null;
};
export type ShortageGroup = { key: string; name: string; supplier: string; unitPrice: number; lines: ShortageLine[] };

/** The round's lines grouped by product, for marking what wasn't supplied. */
export async function getShortageGroups(roundId: number): Promise<ShortageGroup[]> {
  const rows = await sql`
    SELECT i.id, i.order_id, o.order_number, o.customer_name, i.product_id, i.surplus_item_id, i.product_name_he,
           i.supplier_name, i.unit_price, i.quantity, i.supplied_quantity
    FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE o.round_id = ${roundId}`;
  const he = (a: unknown, b: unknown) => String(a).localeCompare(String(b), "he");
  rows.sort((a, b) => he(a.supplier_name, b.supplier_name) || he(a.product_name_he, b.product_name_he) || he(a.customer_name, b.customer_name));
  const groups = new Map<string, ShortageGroup>();
  for (const r of rows) {
    const key = `${r.product_id ?? "x"}:${r.surplus_item_id ?? ""}:${r.product_name_he}:${r.unit_price}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, name: r.product_name_he, supplier: r.supplier_name, unitPrice: Number(r.unit_price), lines: [] };
      groups.set(key, g);
    }
    g.lines.push({
      itemId: r.id,
      orderId: r.order_id,
      orderNumber: r.order_number,
      customerName: r.customer_name,
      quantity: r.quantity,
      suppliedQuantity: r.supplied_quantity,
    });
  }
  return Array.from(groups.values());
}

/**
 * Sets supplied quantities (null = all supplied) and recomputes each touched
 * order: its charge and its shortage credit, including the surcharge going
 * down when the order drops below the threshold.
 */
export async function saveShortages(
  roundId: number,
  entries: { itemId: number; suppliedQuantity: number | null }[],
  actor: string,
): Promise<string | null> {
  const round = await roundInfo(roundId);
  if (!round) return "הסבב לא נמצא";
  if (round.status === "locked") return "הסבב נעול. תיקון נעשה בתנועה ידנית בכרטיס הלקוח.";
  if (!entries.length) return null;
  const ids = entries.map((e) => e.itemId);
  const items = await sql`
    SELECT i.id, i.order_id, i.quantity, i.supplied_quantity FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE o.round_id = ${roundId} AND i.id = ANY(${ids})`;
  const byId = new Map(items.map((i) => [i.id as number, i]));
  const touched = new Set<number>();
  const queries = [];
  for (const e of entries) {
    const item = byId.get(e.itemId);
    if (!item) return "פריט לא שייך לסבב";
    let s = e.suppliedQuantity;
    if (s != null) {
      s = Math.trunc(Number(s));
      if (!Number.isFinite(s) || s < 0) return "כמות לא תקינה";
      if (s >= item.quantity) s = null; // fully supplied
    }
    if (s === item.supplied_quantity) continue;
    queries.push(sql`UPDATE order_items SET supplied_quantity = ${s} WHERE id = ${e.itemId}`);
    touched.add(item.order_id as number);
  }
  if (!queries.length) return null;
  await sql.transaction(queries);
  for (const orderId of Array.from(touched)) await syncOrderTotals(orderId, "admin", actor);
  return null;
}

export type BalanceRow = { id: number; name: string; phone: string; email: string; balance: number; lastPickup: string | null };

/** Every live customer with a non-zero balance, biggest debt first. */
export async function getBalances(): Promise<BalanceRow[]> {
  const rows = await sql`
    SELECT c.id, c.name, c.phone, c.email, SUM(t.amount) AS balance,
           (SELECT MAX(r.pickup_date) FROM orders o JOIN rounds r ON r.id = o.round_id WHERE o.customer_id = c.id) AS last_pickup
    FROM customers c JOIN customer_transactions t ON t.customer_id = c.id
    WHERE c.merged_into_id IS NULL
    GROUP BY c.id
    HAVING SUM(t.amount) <> 0`;
  rows.sort((a, b) => Number(a.balance) - Number(b.balance) || String(a.name).localeCompare(String(b.name), "he"));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    email: r.email,
    balance: Number(r.balance),
    lastPickup: r.last_pickup ? dateKey(r.last_pickup) : null,
  }));
}
