import Link from "next/link";
import { sql } from "@/lib/db";
import { defaultRoundId, listRounds, refreshRoundStatuses } from "@/lib/rounds";
import { formatDay, formatPrice } from "@/lib/format";
import RoundSelect from "@/components/admin/RoundSelect";

export const dynamic = "force-dynamic";

// Orders of a round (spec 4.2), searchable by name or phone.
export default async function OrdersPage({ searchParams }: { searchParams: { round?: string; q?: string } }) {
  await refreshRoundStatuses();
  const rounds = await listRounds();
  const roundId = Number(searchParams.round) || (await defaultRoundId());
  const q = (searchParams.q || "").trim();
  const digits = q.replace(/\D/g, "");
  const like = `%${q.toLowerCase()}%`;
  const orders = roundId
    ? await sql`
        SELECT o.id, o.order_number, o.customer_id, o.customer_name, o.phone, o.items_total, o.surcharge,
               o.surcharge_waived, o.total_amount, o.created_at, o.last_edited_by, o.notes
        FROM orders o
        WHERE o.round_id = ${roundId}
          AND (${q === ""} OR lower(o.customer_name) LIKE ${like}
               OR (${digits.length >= 3} AND regexp_replace(o.phone, '\\D', '', 'g') LIKE ${"%" + digits + "%"}))
        ORDER BY o.order_number DESC`
    : [];
  const total = orders.reduce((s, o) => s + Number(o.total_amount), 0);
  const round = rounds.find((r) => r.id === roundId);

  return (
    <main className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">הזמנות</h1>
        <div className="flex gap-2 flex-wrap items-center">
          {rounds.length > 0 && <RoundSelect rounds={rounds} value={roundId} basePath="/woadmin/orders" />}
          {roundId && (
            <>
              <Link
                href={`/woadmin/orders/new?round=${roundId}`}
                className="bg-green-700 hover:bg-green-800 text-white rounded-lg px-4 py-1.5 text-sm"
              >
                + הזמנה ידנית
              </Link>
              <Link
                href={`/woadmin/orders/items?round=${roundId}`}
                className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm bg-white hover:bg-stone-50"
              >
                מי הזמין מה
              </Link>
              <a
                href={`/api/admin/orders/export?round=${roundId}`}
                className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm bg-white hover:bg-stone-50"
              >
                ייצוא ל-CSV
              </a>
            </>
          )}
        </div>
      </div>
      {!rounds.length && <p className="text-stone-500">עוד אין סבבים.</p>}
      {round && (
        <form className="flex gap-2">
          <input type="hidden" name="round" value={roundId ?? ""} />
          <input
            name="q"
            defaultValue={q}
            placeholder="חיפוש לפי שם או טלפון"
            className="border border-stone-300 rounded-lg px-2 py-1.5 text-sm w-64 bg-white"
          />
          <button className="border border-stone-300 rounded-lg px-3 py-1.5 text-sm bg-white">חיפוש</button>
        </form>
      )}
      {round && (
        <p className="text-sm text-stone-600">
          {orders.length} הזמנות · סה״כ {formatPrice(total)}
          {round.status === "locked" && " · הסבב נעול"}
        </p>
      )}
      {orders.length > 0 && (
        <table className="w-full bg-white rounded-xl border border-stone-200 text-sm">
          <thead>
            <tr className="text-right text-stone-500 border-b">
              <th className="p-2">מס&apos;</th>
              <th className="p-2">לקוח</th>
              <th className="p-2">טלפון</th>
              <th className="p-2">מוצרים</th>
              <th className="p-2">תוספת</th>
              <th className="p-2">סכום</th>
              <th className="p-2">נוצרה</th>
              <th className="p-2">עריכה אחרונה</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id as number} className="border-b last:border-0 hover:bg-stone-50">
                <td className="p-2">
                  <Link href={`/woadmin/orders/${o.id}`} className="text-green-700 hover:underline">
                    {o.order_number as number}
                  </Link>
                </td>
                <td className="p-2">
                  <Link href={`/woadmin/customers/${o.customer_id}`} className="hover:underline">
                    {o.customer_name as string}
                  </Link>
                  {o.notes ? <span title={o.notes as string}> 📝</span> : null}
                </td>
                <td className="p-2" dir="ltr">
                  {o.phone as string}
                </td>
                <td className="p-2">{formatPrice(Number(o.items_total))}</td>
                <td className="p-2">
                  {o.surcharge_waived ? <span className="text-stone-400">ויתור</span> : formatPrice(Number(o.surcharge))}
                </td>
                <td className="p-2 font-semibold">{formatPrice(Number(o.total_amount))}</td>
                <td className="p-2">{formatDay(o.created_at instanceof Date ? o.created_at.toISOString() : String(o.created_at))}</td>
                <td className="p-2">{o.last_edited_by === "admin" ? "מנהל" : "לקוח"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
