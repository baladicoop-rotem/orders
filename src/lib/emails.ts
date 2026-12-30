// Outbound email templates. They render in third-party mail clients, so each
// is self-contained: inline styles, dir="rtl", no app CSS.
import { sql, getSetting } from "./db";
import { sendMail } from "./mailer";
import { balanceLine } from "./domain";
import { dateKey } from "./types";
import { formatCloseTime, formatPickupDate, formatPrice, siteUrl } from "./format";

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export const wrap = (body: string) => `
<div dir="rtl" style="font-family: Arial, sans-serif; font-size: 15px; line-height: 1.7; color: #222; max-width: 600px;">
${body}
</div>`;

export async function sendVerificationCodeEmail(email: string, code: string, purpose: string) {
  const why =
    purpose === "account_login"
      ? "קוד הכניסה ל&quot;החשבון שלי&quot;"
      : purpose === "admin_login"
        ? "קוד הכניסה לממשק הניהול"
        : "קוד האימות להשלמת ההזמנה הראשונה שלך";
  const html = wrap(`
<p>שלום,</p>
<p>${why} הוא:</p>
<p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; direction: ltr; text-align: right;">${code}</p>
<p>הקוד תקף ל-15 דקות. אם לא ביקשת קוד, אפשר להתעלם מהמייל הזה.</p>
<p>בלדי בקטמון</p>`);
  await sendMail(email, `קוד אימות: ${code} — בלדי בקטמון`, html);
}

type Contact = { name?: string; phone?: string; email?: string };

function contactsHtml(json: string): string {
  let list: Contact[] = [];
  try {
    const v = JSON.parse(json || "[]");
    if (Array.isArray(v)) list = v;
  } catch {}
  return list
    .map((c) => {
      const parts: string[] = [];
      if (c.name) parts.push(escapeHtml(c.name));
      if (c.phone) parts.push(`<span dir="ltr">${escapeHtml(c.phone)}</span>`);
      if (c.email) parts.push(`<a href="mailto:${escapeHtml(c.email)}">${escapeHtml(c.email)}</a>`);
      return `<div>${parts.join(" · ")}</div>`;
    })
    .join("");
}

const td = "padding: 4px 8px; border-bottom: 1px solid #ddd;";
const tdNum = `${td} text-align: left; white-space: nowrap;`;

/**
 * The order confirmation (spec 6.1), sent on every submit and every edit.
 * Continues the wording of the coop's old Apps Script email. The last row is
 * "לתשלום" (the balance after this order is a debt, incl. older debt) or
 * "זכות מעודכנת" (credit remains). Never includes the pickup address: that
 * goes only to the week's WhatsApp group.
 */
export async function sendOrderConfirmation(orderId: number, opts: { updated?: boolean } = {}) {
  const rows = await sql`
    SELECT o.id, o.order_number, o.customer_id, o.email, o.notes, o.surcharge, o.total_amount,
           r.pickup_date, r.pickup_hours,
           (SELECT MAX(closes_at) FROM round_suppliers rs WHERE rs.round_id = r.id) AS closes_at
    FROM orders o JOIN rounds r ON r.id = o.round_id WHERE o.id = ${orderId}`;
  const o = rows[0];
  if (!o || !o.email) return;
  const [items, balanceRows, groupName, contactsJson] = await Promise.all([
    sql`SELECT product_name_he, quantity, unit_price FROM order_items WHERE order_id = ${orderId} ORDER BY id`,
    sql`SELECT COALESCE(SUM(amount), 0) AS b FROM customer_transactions WHERE customer_id = ${o.customer_id}`,
    getSetting("distribution_group_name"),
    getSetting("email_contacts"),
  ]);
  const total = Number(o.total_amount);
  const balance = balanceLine(Number(balanceRows[0].b));
  const pickup = formatPickupDate(dateKey(o.pickup_date));
  const closes = o.closes_at
    ? formatCloseTime(o.closes_at instanceof Date ? o.closes_at.toISOString() : String(o.closes_at))
    : "";

  const itemRows = items
    .map(
      (i) =>
        `<tr><td style="${td}">${escapeHtml(i.product_name_he as string)}</td><td style="${tdNum}">${i.quantity}</td><td style="${tdNum}">${formatPrice(Number(i.unit_price) * (i.quantity as number))}</td></tr>`,
    )
    .join("");
  const surchargeRow =
    Number(o.surcharge) > 0
      ? `<tr><td style="${td}" colspan="2">תוספת — לא משתתף/ת בתורנות</td><td style="${tdNum}">${formatPrice(Number(o.surcharge))}</td></tr>`
      : "";
  const olderDebt = balance.label === "לתשלום" && balance.amount > total + 0.001;

  const html = wrap(`
<p>שלום ותודה על ההזמנה.${opts.updated ? " <b>ההזמנה שלך עודכנה.</b>" : ""}</p>
<p>נצרף אותך לקבוצת הווטסאפ &quot;${escapeHtml(groupName || "חלוקת תוצרת בלדי בקטמון")}&quot; לעדכונים לקראת החלוקה ב${pickup}${o.pickup_hours ? ` (${escapeHtml(o.pickup_hours as string)})` : ""}.</p>
<p><b>תזכורת חשובה:</b> התשלום במזומן, בזמן האיסוף.</p>
<p><b>סיכום ההזמנה (מס' ${o.order_number}):</b></p>
<table style="border-collapse: collapse; min-width: 320px;">
  <tr><th style="${td} text-align: right;">מוצר</th><th style="${tdNum}">כמות</th><th style="${tdNum}">מחיר</th></tr>
  ${itemRows}
  ${surchargeRow}
  <tr><td style="${td}" colspan="2"><b>סכום ההזמנה</b></td><td style="${tdNum}"><b>${formatPrice(total)}</b></td></tr>
  <tr><td style="${td}" colspan="2"><b>${balance.label}</b></td><td style="${tdNum}"><b>${formatPrice(balance.amount)}</b></td></tr>
</table>
${olderDebt ? `<p style="font-size: 13px; color: #555;">הסכום לתשלום כולל יתרת חוב מהזמנות קודמות.</p>` : ""}
${o.notes ? `<p>הערות להזמנה: ${escapeHtml(o.notes as string)}</p>` : ""}
<p>לשאלות, תיקונים ותוספות:</p>
${contactsHtml(contactsJson)}
<p>אפשר גם לצפות בהזמנה ולערוך אותה ב<a href="${siteUrl()}/account">&quot;החשבון שלי&quot;</a>${closes ? ` עד ${closes}` : ""}.</p>
<p>בלדי בקטמון</p>`);

  const subject = `${opts.updated ? "עדכון" : "אישור"} הזמנה מס' ${o.order_number} — בלדי בקטמון`;
  await sendMail(o.email as string, subject, html);
  await sql`UPDATE orders SET confirmation_sent_at = NOW() WHERE id = ${orderId}`;
}

/** Account statement / debt reminder (spec 4.3, 4.4). Returns false if there's no email. */
export async function sendStatementEmail(customerId: number, opts: { reminder?: boolean } = {}): Promise<boolean> {
  const { accountStatement } = await import("./customers");
  const { customer, balance, recent } = await accountStatement(customerId);
  if (!customer?.email) return false;
  const status =
    balance < 0
      ? `<b>יתרת חוב: ${formatPrice(-balance)}</b>`
      : balance > 0
        ? `<b>יתרת זכות: ${formatPrice(balance)}</b>`
        : "היתרה מאופסת.";
  const rows = recent
    .map(
      (r) =>
        `<tr><td style="${td}">${r.date}</td><td style="${td}">${escapeHtml(r.label)}${r.note ? ` · ${escapeHtml(r.note)}` : ""}</td><td style="${tdNum}" dir="ltr">${r.amount > 0 ? "+" : ""}${formatPrice(r.amount)}</td></tr>`,
    )
    .join("");
  const html = wrap(`
<p>שלום ${escapeHtml(customer.name)},</p>
<p>${opts.reminder ? "תזכורת ידידותית: " : ""}מצב החשבון שלך בבלדי בקטמון: ${status}</p>
${rows ? `<p>תנועות אחרונות:</p><table style="border-collapse: collapse;">${rows}</table>` : ""}
${balance < 0 ? "<p>את התשלום אפשר להביא במזומן באיסוף הקרוב.</p>" : ""}
<p>פירוט מלא ב<a href="${siteUrl()}/account">&quot;החשבון שלי&quot;</a>.</p>
<p>בלדי בקטמון</p>`);
  await sendMail(customer.email, opts.reminder ? "תזכורת: מצב החשבון בבלדי בקטמון" : "מצב החשבון שלך — בלדי בקטמון", html);
  return true;
}
