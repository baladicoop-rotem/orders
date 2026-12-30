// Messages to duty members (spec 4.5, 6): when the period is published, 2–3
// weeks before, the Saturday-night confirmation request (with a sign-in-free
// confirm link), and Wednesday's practical details. Each is sent by email
// automatically (cron) and is also available as WhatsApp text for admins to
// send by hand. Figures (baskets, amount to pay, where the wallet is) come
// from the orders. The confirm and details wording is admin-editable
// (src/lib/messageTemplates.ts); publish/early stay fixed.
import { sql, getSetting, getTemplate } from "./db";
import { sendMail } from "./mailer";
import { escapeHtml, wrap } from "./emails";
import { dateKey } from "./types";
import { formatPickupDate, formatPrice, siteUrl } from "./format";
import { getRoundHost, getSupplierPlans } from "./purchasing";
import { currentHolder, roundSupplierDue, walletBalance } from "./wallet";
import { SLOT_LABELS, confirmToken, releaseDays, type SlotKind } from "./roster";
import { canSelfRelease, daysBetween, fillTemplate } from "./domain";
import { israelToday } from "./rounds";

export type DutyMessageKind = "publish" | "early" | "confirm" | "details";

type SlotCtx = {
  slotId: number;
  kind: SlotKind;
  customerId: number;
  name: string;
  email: string;
  phone: string;
  partnerName: string;
  roundId: number;
  pickupDate: string;
  pickupHours: string;
  suppliers: string;
};

async function slotCtx(slotId: number): Promise<SlotCtx | null> {
  const rows = await sql`
    SELECT s.id, s.kind, s.customer_id, c.name, c.email, c.phone, p.name AS partner_name,
           r.id AS round_id, r.pickup_date, r.pickup_hours,
           COALESCE((SELECT string_agg(su.name || CASE WHEN su.alt_name <> '' THEN ' (' || su.alt_name || ')' ELSE '' END, ' / ')
                     FROM round_suppliers rs JOIN suppliers su ON su.id = rs.supplier_id WHERE rs.round_id = r.id), '') AS suppliers
    FROM duty_slots s JOIN rounds r ON r.id = s.round_id
    JOIN customers c ON c.id = s.customer_id
    LEFT JOIN customers p ON p.id = s.partner_customer_id
    WHERE s.id = ${slotId}`;
  const r = rows[0];
  if (!r) return null;
  return {
    slotId,
    kind: r.kind,
    customerId: r.customer_id,
    name: r.name,
    email: r.email || "",
    phone: r.phone || "",
    partnerName: r.partner_name || "",
    roundId: r.round_id,
    pickupDate: dateKey(r.pickup_date),
    pickupHours: r.pickup_hours || "",
    suppliers: r.suppliers,
  };
}

const firstName = (n: string) => n.split(/\s+/)[0] || n;
const role = (k: SlotKind) => (k === "transport" ? "הובלה" : "אירוח וחלוקה");

/** Plain-text lines of a message; the email is the same lines as paragraphs. */
async function messageLines(c: SlotCtx, kind: DutyMessageKind): Promise<{ subject: string; lines: string[]; confirmUrl?: string }> {
  const when = formatPickupDate(c.pickupDate);
  const myDuty = `${siteUrl()}/account/duty`;
  const hi = `שלום ${firstName(c.name)},`;
  const withPartner = c.partnerName ? ` (יחד עם ${c.partnerName})` : "";

  if (kind === "publish" || kind === "early") {
    const canRelease = canSelfRelease(c.pickupDate, israelToday(), await releaseDays());
    return {
      subject: `${kind === "publish" ? "שובצת לתורנות" : "תזכורת: תורנות"} ${role(c.kind)} ב${when} — בלדי בקטמון`,
      lines: [
        hi,
        kind === "publish"
          ? `סידור התורנויות פורסם. התורנות שלך: ${role(c.kind)} ב${when}${withPartner}.`
          : `תזכורת: ב${when} (בעוד ${daysBetween(israelToday(), c.pickupDate)} ימים) התורנות שלך: ${role(c.kind)}${withPartner}.`,
        c.suppliers ? `ספק השבוע: ${c.suppliers}.` : "",
        canRelease
          ? `אם זה לא מתאים, אפשר לשחרר את המשבצת בעצמך ב"התורנויות שלי": ${myDuty}`
          : `אם זה לא מתאים, נא לפנות למנהלים להחלפה. התורנויות שלך: ${myDuty}`,
        "תודה! בלדי בקטמון",
      ].filter(Boolean),
    };
  }

  const confirmUrl = `${siteUrl()}/duty/confirm?s=${c.slotId}&c=${c.customerId}&t=${confirmToken(c.slotId, c.customerId)}`;
  const base = { שם: firstName(c.name), תאריך: when, שעות: c.pickupHours, ספק: c.suppliers };
  const withPhone = (p: { name: string; phone?: string } | null) => (p ? `${p.name}${p.phone ? ` (${p.phone})` : ""}` : "");

  if (kind === "confirm") {
    if (c.kind === "transport") {
      const [host, holder, t] = await Promise.all([getRoundHost(c.roundId), currentHolder(), getTemplate("msg_transport_confirm")]);
      const text = fillTemplate(t, {
        ...base,
        מארח: host?.name,
        ארנק_אצל: holder && holder.customerId !== c.customerId ? withPhone(holder) : "",
        קישור_אישור: confirmUrl,
      });
      return { subject: `אישור תורנות ב${when} — בלדי בקטמון`, lines: text.split("\n"), confirmUrl };
    }
    const text = fillTemplate(await getTemplate("msg_host_confirm"), { ...base, קישור_אישור: confirmUrl });
    return { subject: `אישור תורנות ב${when} — בלדי בקטמון`, lines: text.split("\n"), confirmUrl };
  }

  // details (Wednesday)
  const subject = `פרטים לתורנות מחר — ${SLOT_LABELS[c.kind]} — בלדי בקטמון`;
  if (c.kind === "transport") {
    const [plans, due, balance, holder, host, t] = await Promise.all([
      getSupplierPlans(c.roundId),
      roundSupplierDue(c.roundId),
      walletBalance(),
      currentHolder(),
      getRoundHost(c.roundId),
      getTemplate("msg_transport_details"),
    ]);
    const pickup = plans.flatMap((p) => p.rows.filter((r) => r.purchased > 0).map((r) => `${r.name} × ${r.purchased}`));
    const supplierLine = plans.length
      ? plans.map((p) => `${p.supplierName}${p.supplierPhone ? ` (${p.supplierPhone})` : ""}`).join(" / ")
      : c.suppliers;
    const text = fillTemplate(t, {
      ...base,
      ספק: supplierLine,
      מארח: withPhone(host),
      לאסוף: pickup.join(", "),
      לשלם: due.due > 0 ? formatPrice(due.due) : "",
      בארנק: due.due > 0 ? formatPrice(balance) : "",
      חסר: due.due > balance ? formatPrice(due.due - balance) : "",
      ארנק_אצל: holder && holder.customerId !== c.customerId ? withPhone(holder) : "",
      כתובת: host?.address,
      קישור_ספק: `${siteUrl()}/duty/${c.roundId}/supplier`,
    });
    return { subject, lines: text.split("\n") };
  }
  const [baskets, nextTransporter, orders, t] = await Promise.all([
    sql`
      SELECT i.product_name_he, SUM(COALESCE(i.supplied_quantity, i.quantity))::int AS q
      FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.round_id = ${c.roundId} AND i.source = 'weekly_supplier'
      GROUP BY i.product_name_he`,
    sql`
      SELECT cu.name, cu.phone FROM rounds r JOIN duty_slots s ON s.round_id = r.id AND s.kind = 'transport'
      JOIN customers cu ON cu.id = s.customer_id
      WHERE r.pickup_date > ${c.pickupDate}::date ORDER BY r.pickup_date LIMIT 1`,
    sql`SELECT COUNT(*)::int AS n FROM orders WHERE round_id = ${c.roundId}`,
    getTemplate("msg_host_details"),
  ]);
  const text = fillTemplate(t, {
    ...base,
    הזמנות: orders[0].n,
    לחלק: baskets.filter((b) => b.q > 0).map((b) => `${b.product_name_he} × ${b.q}`).join(", "),
    מוביל_הבא: nextTransporter.length ? withPhone(nextTransporter[0] as { name: string; phone: string }) : "",
    קישור_חלוקה: `${siteUrl()}/duty/${c.roundId}/distribution`,
    קישור_קליטה: `${siteUrl()}/duty/${c.roundId}/intake`,
    קישור_ארנק: `${siteUrl()}/duty/${c.roundId}/wallet`,
  });
  return { subject, lines: text.split("\n") };
}

/** WhatsApp text for a slot's message (admins send it by hand). */
export async function dutyMessageText(slotId: number, kind: DutyMessageKind): Promise<string | null> {
  const c = await slotCtx(slotId);
  if (!c) return null;
  return (await messageLines(c, kind)).lines.join("\n");
}

/**
 * Emails one message to the slot's holder and stamps it, so it's never sent
 * twice. Returns false when there's nobody to send to.
 */
export async function sendDutyMessage(slotId: number, kind: DutyMessageKind): Promise<boolean> {
  const c = await slotCtx(slotId);
  if (!c || !c.email) return false;
  const m = await messageLines(c, kind);
  const linkify = (s: string) => escapeHtml(s).replace(/(https?:\/\/[^\s)]+)/g, '<a href="$1">$1</a>');
  const body = m.lines
    .map((l) =>
      m.confirmUrl && l.includes(m.confirmUrl)
        ? `<p><a href="${m.confirmUrl}" style="display:inline-block;background:#0D6168;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold;">אישור התורנות</a></p>`
        : `<p>${linkify(l)}</p>`,
    )
    .join("\n");
  await sendMail(c.email, m.subject, wrap(body));
  if (kind === "publish") await sql`UPDATE duty_slots SET reminded_publish_at = NOW() WHERE id = ${slotId}`;
  if (kind === "early") await sql`UPDATE duty_slots SET reminded_early_at = NOW() WHERE id = ${slotId}`;
  if (kind === "confirm") await sql`UPDATE duty_slots SET reminded_confirm_at = NOW() WHERE id = ${slotId}`;
  if (kind === "details") await sql`UPDATE duty_slots SET reminded_details_at = NOW() WHERE id = ${slotId}`;
  return true;
}

/** Text for posting the board in the group: every week, who's on, what's free. */
export async function boardGroupText(periodId: number): Promise<string> {
  const [p, weeks] = await Promise.all([
    sql`SELECT name FROM duty_periods WHERE id = ${periodId}`,
    sql`
      SELECT r.pickup_date, s.kind, c.name,
             COALESCE((SELECT string_agg(su.name, ' / ') FROM round_suppliers rs JOIN suppliers su ON su.id = rs.supplier_id
                       WHERE rs.round_id = r.id), '') AS suppliers
      FROM rounds r JOIN duty_slots s ON s.round_id = r.id LEFT JOIN customers c ON c.id = s.customer_id
      WHERE r.duty_period_id = ${periodId} ORDER BY r.pickup_date, s.kind DESC`,
  ]);
  const byDate = new Map<string, { suppliers: string; transport: string; host: string }>();
  for (const w of weeks) {
    const d = dateKey(w.pickup_date);
    const e = byDate.get(d) ?? { suppliers: w.suppliers, transport: "", host: "" };
    e[w.kind as SlotKind] = w.name || "🟢 פנוי";
    byDate.set(d, e);
  }
  const free = weeks.filter((w) => !w.name).length;
  const lines = [`סידור התורנויות — ${p[0]?.name ?? ""}`, ""];
  for (const [d, e] of Array.from(byDate)) {
    lines.push(`*${formatPickupDate(d)}*${e.suppliers ? ` · ${e.suppliers}` : ""}`);
    lines.push(`הובלה: ${e.transport} · אירוח: ${e.host}`);
  }
  lines.push("");
  lines.push(free ? `יש ${free} משבצות פנויות. להרשמה: ${siteUrl()}/account/duty` : `כל המשבצות מלאות, תודה! ${siteUrl()}/account/duty`);
  return lines.join("\n");
}

/** Admin alert (email) when someone releases their slot. */
export async function sendReleaseAlert(customerId: number, kind: SlotKind, pickupDate: string) {
  const to = (await getSetting("admin_email")).trim();
  if (!to) return;
  const c = await sql`SELECT name FROM customers WHERE id = ${customerId}`;
  const html = wrap(`
<p>שלום,</p>
<p>${escapeHtml(c[0]?.name ?? "")} שחרר/ה את משבצת ה${role(kind)} ב${formatPickupDate(pickupDate)}. המשבצת פנויה שוב.</p>
<p><a href="${siteUrl()}/woadmin/duty">ללוח התורנויות</a></p>
<p>בלדי בקטמון</p>`);
  try {
    await sendMail(to, `משבצת תורנות התפנתה — ${formatPickupDate(pickupDate)}`, html);
  } catch (e) {
    console.error("release alert", e);
  }
}
