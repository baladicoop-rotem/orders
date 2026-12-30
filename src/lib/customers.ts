// Admin-side customer helpers (spec 4.3): contact uniqueness, the account
// statement text, merging duplicates.
import { sql } from "./db";
import { balanceLine, normalizePhone } from "./domain";
import { TRANSACTION_LABELS, formatDay, formatPrice, siteUrl } from "./format";

/** Another live customer already using this phone (primary or extra), if any. */
export async function phoneOwner(phone: string, exceptCustomerId = 0): Promise<number | null> {
  const digits = normalizePhone(phone);
  if (!digits) return null;
  const rows = await sql`
    SELECT id FROM customers WHERE phone_digits = ${digits} AND merged_into_id IS NULL AND id <> ${exceptCustomerId}
    UNION ALL
    SELECT cc.customer_id FROM customer_contacts cc JOIN customers c ON c.id = cc.customer_id
    WHERE cc.kind = 'phone' AND cc.value_key = ${digits} AND c.merged_into_id IS NULL AND cc.customer_id <> ${exceptCustomerId}
    LIMIT 1`;
  return rows.length ? (rows[0].id as number) : null;
}

export type StatementRow = { date: string; label: string; amount: number; note: string };

/** Balance and the latest ledger rows, for the statement email/WhatsApp. */
export async function accountStatement(customerId: number, limit = 10) {
  const [c, b, rows] = await Promise.all([
    sql`SELECT name, phone, email FROM customers WHERE id = ${customerId}`,
    sql`SELECT COALESCE(SUM(amount), 0) AS b FROM customer_transactions WHERE customer_id = ${customerId}`,
    sql`
      SELECT t.type, t.amount, t.note, t.created_at, r.pickup_date, o.order_number
      FROM customer_transactions t
      LEFT JOIN rounds r ON r.id = t.round_id LEFT JOIN orders o ON o.id = t.order_id
      WHERE t.customer_id = ${customerId}
      ORDER BY COALESCE(r.pickup_date, t.created_at::date) DESC, t.id DESC LIMIT ${limit}`,
  ]);
  const balance = Number(b[0].b);
  const recent: StatementRow[] = rows.map((r) => ({
    date: formatDay(r.pickup_date ? (r.pickup_date instanceof Date ? r.pickup_date.toISOString().slice(0, 10) : String(r.pickup_date)) : r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at)),
    label: TRANSACTION_LABELS[r.type as string] || (r.type as string),
    amount: Number(r.amount),
    note: [r.order_number ? `הזמנה ${r.order_number}` : "", r.note as string].filter(Boolean).join(" · "),
  }));
  return { customer: c[0] as { name: string; phone: string; email: string } | undefined, balance, recent };
}

/** The WhatsApp/plain-text version of the statement. */
export function statementText(name: string, balance: number, recent: StatementRow[]): string {
  const line = balanceLine(balance);
  const status = balance < 0 ? `יתרת חוב: ${formatPrice(-balance)}` : balance > 0 ? `יתרת זכות: ${formatPrice(balance)}` : "היתרה מאופסת.";
  return [
    `שלום ${name},`,
    `מצב החשבון שלך בבלדי בקטמון: ${status}`,
    recent.length ? "תנועות אחרונות:\n" + recent.map((r) => `${r.date} ${r.label} ${r.amount > 0 ? "+" : ""}${formatPrice(r.amount)}`).join("\n") : "",
    line.label === "לתשלום" && line.amount > 0 ? "את התשלום אפשר להביא במזומן באיסוף הקרוב." : "",
    `פירוט מלא ב"החשבון שלי": ${siteUrl()}/account`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Merges a duplicate customer into `intoId` (spec 4.3): orders, ledger rows,
 * duty slots and wallet references move over, the duplicate's phone and
 * email become extra contacts, and the duplicate is kept as inactive with
 * merged_into_id set. Refused if both have an order in the same round (one
 * order per customer per round): merge those orders by hand first.
 */
export async function mergeCustomers(intoId: number, fromId: number): Promise<string | null> {
  if (intoId === fromId) return "אי אפשר לאחד לקוח עם עצמו";
  const both = await sql`SELECT id, phone, phone_digits, email, merged_into_id FROM customers WHERE id IN (${intoId}, ${fromId})`;
  const from = both.find((c) => c.id === fromId);
  const into = both.find((c) => c.id === intoId);
  if (!from || !into) return "לקוח לא נמצא";
  if (from.merged_into_id || into.merged_into_id) return "אחד הלקוחות כבר אוחד";
  const clash = await sql`
    SELECT a.round_id FROM orders a JOIN orders b ON a.round_id = b.round_id
    WHERE a.customer_id = ${intoId} AND b.customer_id = ${fromId} LIMIT 1`;
  if (clash.length) return "לשני הלקוחות יש הזמנה באותו סבב. יש לאחד את ההזמנות ידנית (להעביר פריטים ולמחוק אחת) לפני איחוד הלקוחות.";

  const extra = [];
  if (from.phone_digits && from.phone_digits !== into.phone_digits) {
    extra.push(sql`INSERT INTO customer_contacts (customer_id, kind, value, value_key)
                   VALUES (${intoId}, 'phone', ${from.phone}, ${from.phone_digits})`);
  }
  const fromEmail = String(from.email || "").trim().toLowerCase();
  if (fromEmail && fromEmail !== String(into.email || "").trim().toLowerCase()) {
    extra.push(sql`INSERT INTO customer_contacts (customer_id, kind, value, value_key)
                   VALUES (${intoId}, 'email', ${from.email}, ${fromEmail})`);
  }
  await sql.transaction([
    sql`UPDATE orders SET customer_id = ${intoId} WHERE customer_id = ${fromId}`,
    sql`UPDATE customer_transactions SET customer_id = ${intoId} WHERE customer_id = ${fromId}`,
    sql`UPDATE customer_contacts SET customer_id = ${intoId} WHERE customer_id = ${fromId}`,
    sql`UPDATE duty_slots SET customer_id = ${intoId} WHERE customer_id = ${fromId}`,
    sql`UPDATE duty_slots SET partner_customer_id = ${intoId} WHERE partner_customer_id = ${fromId}`,
    sql`UPDATE duty_slot_events SET customer_id = ${intoId} WHERE customer_id = ${fromId}`,
    sql`UPDATE wallet_entries SET customer_id = ${intoId} WHERE customer_id = ${fromId}`,
    sql`UPDATE wallet_handovers SET holder_customer_id = ${intoId} WHERE holder_customer_id = ${fromId}`,
    sql`UPDATE users SET customer_id = ${intoId} WHERE customer_id = ${fromId}`,
    sql`INSERT INTO duty_profiles (customer_id, roles, supplier_ids, availability_notes, desired_frequency, roster_status, distribution_address)
        SELECT ${intoId}, roles, supplier_ids, availability_notes, desired_frequency, roster_status, distribution_address
        FROM duty_profiles WHERE customer_id = ${fromId}
        ON CONFLICT (customer_id) DO NOTHING`,
    sql`UPDATE customers SET is_duty_participant = is_duty_participant OR
          (SELECT is_duty_participant FROM customers WHERE id = ${fromId}) WHERE id = ${intoId}`,
    sql`UPDATE customers SET merged_into_id = ${intoId}, status = 'inactive',
          notes = trim(notes || E'\n' || 'אוחד ללקוח ' || ${intoId}::text) WHERE id = ${fromId}`,
    ...extra,
  ]);
  return null;
}
