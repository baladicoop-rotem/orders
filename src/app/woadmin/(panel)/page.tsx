import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ROUND_DATE_COOKIE, dateKey, formatPrice, resolveRoundDateParam, roundDateLabel } from "@/lib/types";
import Link from "next/link";
import BulkEmailReminderButton from "@/components/BulkEmailReminderButton";
import { getSessionRole } from "@/lib/auth";
import RoundDateSelect from "@/components/RoundDateSelect";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  const role = await getSessionRole();
  const dates = (await sql`
    SELECT DISTINCT o.delivery_date, r.slug AS round_slug
    FROM orders o JOIN round_types r ON r.id = o.round_type_id
    WHERE o.delivery_date IS NOT NULL
    ORDER BY o.delivery_date DESC LIMIT 20`) as { delivery_date: string; round_slug: string }[];

  // "all" is a distinct sentinel from "no ?date= yet" (same convention as
  // /woadmin/bookkeeping) — otherwise an explicit empty selection can't be
  // told apart from a fresh page load, and always falls back to the default.
  const cookieDate = cookies().get(ROUND_DATE_COOKIE)?.value;
  const resolvedDate = resolveRoundDateParam(searchParams.date, cookieDate, dates, { allowAll: true });
  const selectedDate = resolvedDate === "all" ? "" : resolvedDate;

  const orders = selectedDate
    ? await sql`
        SELECT o.*, p.neighborhood AS pickup_name FROM orders o
        LEFT JOIN pickup_points p ON o.pickup_point_id = p.id
        WHERE o.delivery_date = ${selectedDate}
        ORDER BY o.created_at DESC`
    : await sql`
        SELECT o.*, p.neighborhood AS pickup_name FROM orders o
        LEFT JOIN pickup_points p ON o.pickup_point_id = p.id
        ORDER BY o.created_at DESC LIMIT 100`;

  const totalSum = orders.reduce((s, o) => s + Number(o.total_amount), 0);

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h1 className="text-2xl font-bold">הזמנות</h1>
        <div className="flex gap-2 flex-wrap">
          <RoundDateSelect
            value={selectedDate || "all"}
            basePath="/woadmin"
            options={[
              { value: "all", label: "כל הסבבים" },
              ...dates.map((d) => ({
                value: dateKey(d.delivery_date),
                label: roundDateLabel(dateKey(d.delivery_date), d.round_slug),
              })),
            ]}
          />
          <a
            href={`/api/admin/orders/export${selectedDate ? `?date=${selectedDate}` : ""}`}
            className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm hover:bg-stone-50 bg-white"
          >
            ייצוא ל-CSV
          </a>
        </div>
      </div>

      <div className="flex gap-4 mb-4 text-sm flex-wrap">
        <span className="bg-white border border-stone-200 rounded-lg px-3 py-2">
          <b>{orders.length}</b> הזמנות
        </span>
        <span className="bg-white border border-stone-200 rounded-lg px-3 py-2">
          סה&quot;כ: <b className="text-green-800">{formatPrice(totalSum)}</b>
        </span>
      </div>

      {selectedDate && (
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          {role?.isAdmin && (
            <BulkEmailReminderButton date={selectedDate} count={orders.filter((o) => o.email).length} />
          )}
          <Link
            href={`/woadmin/whatsapp-reminders?date=${selectedDate}`}
            className="bg-[#25D366] hover:bg-[#1ebe57] text-white rounded-lg px-4 py-1.5 text-sm"
          >
            שליחת תזכורת לכולם (ווטסאפ)
          </Link>
        </div>
      )}

      <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-right">
            <tr>
              <th className="p-3">מס&apos;</th>
              <th className="p-3">שם</th>
              <th className="p-3">טלפון</th>
              <th className="p-3">יעד</th>
              <th className="p-3">הערות</th>
              <th className="p-3">סכום</th>
              <th className="p-3">מיילים</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id as number} className="border-t border-stone-100 hover:bg-stone-50">
                <td className="p-3 font-semibold">{o.order_number as number}</td>
                <td className="p-3">{o.customer_name as string}</td>
                <td className="p-3" dir="ltr">{o.phone as string}</td>
                <td className="p-3">
                  {o.is_home_delivery ? `משלוח: ${o.delivery_address}` : (o.pickup_name as string) || "-"}
                </td>
                <td className="p-3 max-w-[200px] truncate" title={(o.notes as string) || ""}>
                  {(o.notes as string) || ""}
                </td>
                <td className="p-3 whitespace-nowrap">{formatPrice(Number(o.total_amount))}</td>
                <td className="p-3 text-xs whitespace-nowrap">
                  {o.confirmation_sent_at ? "✓ אישור" : ""}
                  {o.reminder_sent_at ? " ✓ תזכורת" : ""}
                </td>
                <td className="p-3">
                  <Link href={`/woadmin/orders/${o.id}`} className="text-green-700 hover:underline">
                    פתיחה
                  </Link>
                </td>
              </tr>
            ))}
            {!orders.length && (
              <tr>
                <td colSpan={8} className="p-6 text-center text-stone-400">
                  אין הזמנות להצגה
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
