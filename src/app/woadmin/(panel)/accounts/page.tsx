import Link from "next/link";
import { sql } from "@/lib/db";
import { listRounds, refreshRoundStatuses } from "@/lib/rounds";
import { ROUND_STATUS_LABELS, formatDay, formatPrice } from "@/lib/format";

export const dynamic = "force-dynamic";

const btn = "border border-stone-300 rounded-lg px-3 py-1.5 text-sm bg-white hover:bg-stone-50";

// Accounts hub (spec 4.4): per-round intake and shortages, balances.
export default async function AccountsPage() {
  await refreshRoundStatuses();
  const [rounds, totals, perRound] = await Promise.all([
    listRounds(12),
    sql`
      SELECT COALESCE(SUM(b) FILTER (WHERE b < 0), 0) AS debt, COALESCE(SUM(b) FILTER (WHERE b > 0), 0) AS credit,
             COUNT(*) FILTER (WHERE b < 0)::int AS debtors
      FROM (SELECT SUM(amount) AS b FROM customer_transactions GROUP BY customer_id) x`,
    sql`
      SELECT round_id,
             COALESCE(SUM(amount) FILTER (WHERE type = 'payment'), 0) AS paid,
             COALESCE(SUM(amount) FILTER (WHERE type = 'shortage_credit'), 0) AS shortages
      FROM customer_transactions WHERE round_id IS NOT NULL GROUP BY round_id`,
  ]);
  const t = totals[0];
  const by = new Map(perRound.map((r) => [r.round_id as number, r]));
  const shown = rounds.filter((r) => r.status !== "draft");

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">חשבונות</h1>
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-stone-200 p-3">
          <div className="text-xs text-stone-500">סך חובות</div>
          <div className="text-xl font-semibold text-red-700">{formatPrice(-Number(t.debt))}</div>
          <div className="text-xs text-stone-500">{t.debtors} לקוחות</div>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-3">
          <div className="text-xs text-stone-500">סך זכויות</div>
          <div className="text-xl font-semibold text-green-700">{formatPrice(Number(t.credit))}</div>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-3 flex items-center">
          <Link href="/woadmin/accounts/balances" className={btn}>דוח יתרות ותזכורות חוב</Link>
        </div>
      </div>
      <section className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-stone-500">
            <tr>
              <th className="text-right p-2">סבב</th>
              <th className="text-right p-2">סטטוס</th>
              <th className="text-right p-2">הזמנות</th>
              <th className="text-right p-2">נקלט במזומן</th>
              <th className="text-right p-2">זיכויי חוסר</th>
              <th className="p-2"></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const x = by.get(r.id);
              return (
                <tr key={r.id} className="border-t border-stone-100">
                  <td className="p-2"><Link className="text-green-800 hover:underline" href={`/woadmin/rounds/${r.id}`}>{formatDay(r.pickupDate)}</Link></td>
                  <td className="p-2">{ROUND_STATUS_LABELS[r.status] || r.status}</td>
                  <td className="p-2">{r.orderCount} · {formatPrice(r.ordersTotal)}</td>
                  <td className="p-2">{formatPrice(Number(x?.paid || 0))}</td>
                  <td className="p-2">{formatPrice(Number(x?.shortages || 0))}</td>
                  <td className="p-2 flex gap-2 justify-end">
                    <Link className={btn} href={`/woadmin/accounts/intake/${r.id}`}>קליטת תשלומים</Link>
                    <Link className={btn} href={`/woadmin/accounts/shortages/${r.id}`}>חוסרים</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length && <p className="p-3 text-stone-500 text-sm">אין עדיין סבבים פעילים.</p>}
      </section>
    </main>
  );
}
