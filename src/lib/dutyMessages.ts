// Messages to duty members (spec 4.5, 6): when the period is published, 2–3
// weeks before, the Saturday-night confirmation request (with a sign-in-free
// confirm link), and Wednesday's practical details. Each is sent by email
// automatically (cron) and is also available as WhatsApp text for admins to
// send by hand. Figures (baskets, amount to pay, where the wallet is) come
// from the orders.
import { sql, getSetting } from "./db";
import { sendMail } from "./mailer";
import { escapeHtml, wrap } from "./emails";
import { dateKey } from "./types";
import { formatPickupDate, formatPrice, siteUrl } from "./format";
import { getRoundHost, getSupplierPlans } from "./purchasing";
import { currentHolder, roundSupplierDue, walletBalance } from "./wallet";
import { SLOT_LABELS, confirmToken, releaseDays, type SlotKind } from "./roster";
import { canSelfRelease, daysBetween } from "./domain";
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

  if (kind === "confirm") {
    const confirmUrl = `${siteUrl()}/duty/confirm?s=${c.slotId}&c=${c.customerId}&t=${confirmToken(c.slotId, c.customerId)}`;
    const lines = [hi];
    if (c.kind === "transport") {
      const [host, holder] = await Promise.all([getRoundHost(c.roundId), currentHolder()]);
      lines.push(`רק מוודאים שאפשר לך להוביל ב${when}${c.suppliers ? ` מ${c.suppliers}` : ""}.${host ? ` החלוקה אצל ${host.name}.` : ""}`);
      if (holder && holder.customerId !== c.customerId) lines.push(`הארנק כרגע אצל ${holder.name}${holder.phone ? ` (${holder.phone})` : ""}.`);
      else if (holder) lines.push("הארנק אצלך.");
    } else {
      lines.push(`רק מוודאים שאפשר לך לארח את החלוקה ב${when}${c.pickupHours ? ` (${c.pickupHours})` : ""}.`);
    }
    lines.push(`לאישור: ${confirmUrl}`, "אם משהו השתנה, נא לעדכן את המנהלים בהקדם. תודה!");
    return { subject: `אישור תורנות ב${when} — בלדי בקטמון`, lines, confirmUrl };
  }

  // details (Wednesday)
  const lines = [hi];
  if (c.kind === "transport") {
    const [plans, due, balance, holder, host] = await Promise.all([
      getSupplierPlans(c.roundId),
      roundSupplierDue(c.roundId),
      walletBalance(),
      currentHolder(),
      getRoundHost(c.roundId),
    ]);
    lines.push(`פרטים להובלה מחר, ${when}:`);
    lines.push(`- לתאם שעת איסוף עם הספק${host ? ` ועם ${host.name}${host.phone ? ` (${host.phone})` : ""}` : ""}.`);
    for (const p of plans) {
      const items = p.rows.filter((r) => r.purchased > 0).map((r) => `${r.name} × ${r.purchased}`);
      if (items.length) lines.push(`- לאסוף מ${p.supplierName}${p.supplierPhone ? ` (${p.supplierPhone})` : ""}: ${items.join(", ")}.`);
    }
    if (due.due > 0) lines.push(`- לשלם לספק: ${formatPrice(due.due)}. בארנק אמורים להיות ${formatPrice(balance)}.`);
    if (due.due > balance) {
      lines.push(`- חסרים בארנק ${formatPrice(due.due - balance)}. אם משלימים מכסף שלך, נא לרשום "הוספתי כסף" במסך הארנק, וזה ייכנס לזכות בחשבון שלך.`);
    }
    if (holder && holder.customerId !== c.customerId) lines.push(`- הארנק אצל ${holder.name}${holder.phone ? ` (${holder.phone})` : ""}.`);
    if (host?.address) lines.push(`- כתובת החלוקה: ${host.address}.`);
    lines.push(`מסך הספק וכפתור "שילמתי": ${siteUrl()}/duty/${c.roundId}/supplier`);
  } else {
    const [baskets, nextTransporter] = await Promise.all([
      sql`
        SELECT i.product_name_he, SUM(COALESCE(i.supplied_quantity, i.quantity))::int AS q
        FROM order_items i JOIN orders o ON o.id = i.order_id
        WHERE o.round_id = ${c.roundId} AND i.source = 'weekly_supplier'
        GROUP BY i.product_name_he`,
      sql`
        SELECT cu.name, cu.phone FROM rounds r JOIN duty_slots s ON s.round_id = r.id AND s.kind = 'transport'
        JOIN customers cu ON cu.id = s.customer_id
        WHERE r.pickup_date > ${c.pickupDate}::date ORDER BY r.pickup_date LIMIT 1`,
    ]);
    const orders = await sql`SELECT COUNT(*)::int AS n FROM orders WHERE round_id = ${c.roundId}`;
    lines.push(`פרטים לחלוקה מחר, ${when}${c.pickupHours ? ` (${c.pickupHours})` : ""}:`);
    lines.push(`- ${orders[0].n} הזמנות.${baskets.length ? ` לחלק: ${baskets.filter((b) => b.q > 0).map((b) => `${b.product_name_he} × ${b.q}`).join(", ")}.` : ""}`);
    lines.push(`- כשהסלים מוכנים: הודעה מוכנה לקבוצה, מדבקות ורשימת איסוף במסך יום החלוקה: ${siteUrl()}/duty/${c.roundId}/distribution`);
    lines.push(`- בסוף: לקלוט את התשלומים (${siteUrl()}/duty/${c.roundId}/intake) ולספור את הארנק (${siteUrl()}/duty/${c.roundId}/wallet).`);
    if (nextTransporter.length) {
      lines.push(`- בשבוע הבא מוביל/ה ${nextTransporter[0].name}${nextTransporter[0].phone ? ` (${nextTransporter[0].phone})` : ""} — הארנק עובר אליו/ה.`);
    }
  }
  lines.push("תודה! בלדי בקטמון");
  return { subject: `פרטים לתורנות מחר — ${SLOT_LABELS[c.kind]} — בלדי בקטמון`, lines };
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
