import Link from "next/link";
import { sql } from "@/lib/db";
import { formatDay, formatPrice } from "@/lib/format";
import { dateKey } from "@/lib/types";

export const dynamic = "force-dynamic";

const FILTERS: Record<string, string> = {
  all: "כולם (פעילים)",
  debt: "בחוב",
  credit: "בזכות",
  duty: "משתתפי תורנות",
  pending: "ממתינים לאישור",
  inactive: "לא פעילים",
};

// Customers list (spec 4.3): search by name, phone or email, plus filters.
export default async function CustomersPage({ searchParams }: { searchParams: { q?: string; f?: string } }) {
  const q = (searchParams.q || "").trim();
  const f = FILTERS[searchParams.f || ""] ? searchParams.f! : "all";
  const like = `%${q.toLowerCase()}%`;
  const digits = q.replace(/\D/g, "");
  const rows = await sql`
    WITH b AS (SELECT customer_id, SUM(amount) AS balance FROM customer_transactions GROUP BY customer_id),
         o AS (SELECT o.customer_id, COUNT(*) AS order_count, MAX(r.pickup_date) AS last_pickup
               FROM orders o JOIN rounds r ON r.id = o.round_id GROUP BY o.customer_id)
    SELECT c.id, c.name, c.phone, c.email, c.status, c.is_duty_participant,
           COALESCE(b.balance, 0) AS balance, COALESCE(o.order_count, 0) AS order_count, o.last_pickup
    FROM customers c LEFT JOIN b ON b.customer_id = c.id LEFT JOIN o ON o.customer_id = c.id
    WHERE c.merged_into_id IS NULL
      AND (${q === ""} OR lower(c.name) LIKE ${like} OR lower(c.email) LIKE ${like}
           OR (${digits.length >= 3} AND c.phone_digits LIKE ${"%" + digits + "%"})
           OR EXISTS (SELECT 1 FROM customer_contacts cc WHERE cc.customer_id = c.id
                      AND (lower(cc.value) LIKE ${like} OR (${digits.length >= 3} AND cc.value_key LIKE ${"%" + digits + "%"}))))
      AND CASE ${f}::text
            WHEN 'inactive' THEN c.status = 'inactive'
            WHEN 'pending' THEN c.status = 'pending'
            WHEN 'debt' THEN COALESCE(b.balance, 0) < 0
            WHEN 'credit' THEN COALESCE(b.balance, 0) > 0
            WHEN 'duty' THEN c.is_duty_participant AND c.status <> 'inactive'
            ELSE c.status <> 'inactive'
          END
    `;
  rows.sort((a, b) => String(a.name).localeCompare(String(b.name), "he"));
  const sum = rows.reduce((s, r) => s + Number(r.balance), 0);

  return (
    <main className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">לקוחות</h1>
        <Link href="/woadmin/customers/new" className="bg-green-700 hover:bg-green-800 text-white rounded-lg px-4 py-1.5 text-sm">
          + לקוח חדש
        </Link>
      </div>
      <form className="flex gap-2 flex-wrap items-center">
        <input name="q" defaultValue={q} placeholder="חיפוש לפי שם, טלפון או מייל" className="border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white w-64" />
        <select name="f" defaultValue={f} className="border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white">
          {Object.entries(FILTERS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <button className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm bg-white hover:bg-stone-50">סינון</button>
        <span className="text-sm text-stone-500">
          {rows.length} לקוחות · סה״כ יתרות: <span dir="ltr">{formatPrice(sum)}</span>
        </span>
      </form>
      <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-stone-500">
            <tr>
              <th className="text-right p-2">שם</th>
              <th className="text-right p-2">טלפון</th>
              <th className="text-right p-2">מייל</th>
              <th className="text-right p-2">יתרה</th>
              <th className="text-right p-2">הזמנות</th>
              <th className="text-right p-2">הזמנה אחרונה</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const bal = Number(r.balance);
              return (
                <tr key={r.id} className="border-t border-stone-100 hover:bg-stone-50">
                  <td className="p-2">
                    <Link href={`/woadmin/customers/${r.id}`} className="text-green-800 hover:underline font-medium">{r.name}</Link>
                    {r.is_duty_participant && <span className="mr-1 text-xs text-stone-500">· תורנות</span>}
                    {r.status === "pending" && <span className="mr-1 text-xs text-amber-700">· ממתין</span>}
                    {r.status === "inactive" && <span className="mr-1 text-xs text-stone-400">· לא פעיל</span>}
                  </td>
                  <td className="p-2" dir="ltr">{r.phone}</td>
                  <td className="p-2">{r.email}</td>
                  <td className={`p-2 ${bal < 0 ? "text-red-700" : bal > 0 ? "text-green-700" : ""}`} dir="ltr">{formatPrice(bal)}</td>
                  <td className="p-2">{Number(r.order_count)}</td>
                  <td className="p-2">{r.last_pickup ? formatDay(dateKey(r.last_pickup)) : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="p-4 text-stone-500">לא נמצאו לקוחות.</p>}
      </div>
    </main>
  );
}
