import Link from "next/link";
import { listRounds, refreshRoundStatuses } from "@/lib/rounds";
import { ROUND_STATUS_LABELS, formatPickupDate, formatPrice } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function RoundsPage() {
  await refreshRoundStatuses();
  const rounds = await listRounds(100);
  return (
    <main>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">סבבים</h1>
        <Link href="/woadmin/rounds/new" className="bg-green-700 hover:bg-green-800 text-white rounded-lg px-4 py-1.5 text-sm">
          + סבב חדש
        </Link>
      </div>
      {!rounds.length && <p className="text-stone-500">עוד אין סבבים.</p>}
      <table className="w-full bg-white rounded-xl border border-stone-200 text-sm">
        <thead>
          <tr className="text-right text-stone-500 border-b">
            <th className="p-2">איסוף</th>
            <th className="p-2">ספק השבוע</th>
            <th className="p-2">סטטוס</th>
            <th className="p-2">הזמנות</th>
            <th className="p-2">סכום</th>
          </tr>
        </thead>
        <tbody>
          {rounds.map((r) => (
            <tr key={r.id} className="border-b last:border-0 hover:bg-stone-50">
              <td className="p-2">
                <Link href={`/woadmin/rounds/${r.id}`} className="text-green-700 hover:underline">
                  {formatPickupDate(r.pickupDate)} {r.pickupDate.slice(0, 4)}
                </Link>
              </td>
              <td className="p-2">{r.suppliers}</td>
              <td className="p-2">{ROUND_STATUS_LABELS[r.status]}</td>
              <td className="p-2">{r.orderCount}</td>
              <td className="p-2">{formatPrice(r.ordersTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
