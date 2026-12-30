import Link from "next/link";
import { defaultRoundId, listRounds, refreshRoundStatuses } from "@/lib/rounds";
import { getRoundHost, getRoundMoney, getStockLines, getSupplierPlans } from "@/lib/purchasing";
import { formatPrice } from "@/lib/format";
import RoundSelect from "@/components/admin/RoundSelect";
import SupplierSheet from "@/components/admin/SupplierSheet";
import RegisterSurplusButton from "@/components/admin/RegisterSurplusButton";
import PrintButton from "@/components/PrintButton";

export const dynamic = "force-dynamic";

const tile = "bg-white rounded-xl border border-stone-200 p-3";

// Supplier summary, restock list and money summary of a round (spec 4.7, 4.11).
export default async function PurchasingPage({ searchParams }: { searchParams: { round?: string } }) {
  await refreshRoundStatuses();
  const rounds = await listRounds();
  const roundId = Number(searchParams.round) || (await defaultRoundId());
  const round = rounds.find((r) => r.id === roundId);
  if (!round) {
    return <main><h1 className="text-2xl font-bold">רכש לספקים</h1><p className="text-stone-500">עוד אין סבבים.</p></main>;
  }
  const [plans, stock, host] = await Promise.all([getSupplierPlans(round.id), getStockLines(round.id), getRoundHost(round.id)]);
  const money = await getRoundMoney(round.id, plans);
  const surplusCount = plans.reduce((n, p) => n + p.rows.filter((r) => r.surplus).length, 0);

  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2 no-print">
        <h1 className="text-2xl font-bold">רכש לספקים</h1>
        <div className="flex gap-2 flex-wrap items-center">
          <RoundSelect rounds={rounds} value={round.id} basePath="/woadmin/purchasing" />
          <Link href={`/duty/${round.id}/supplier`} className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm bg-white hover:bg-stone-50">
            מסך המוביל/ה
          </Link>
          <PrintButton />
        </div>
      </div>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className={tile}><div className="text-xs text-stone-500">הכנסות מלקוחות</div><div className="text-lg font-semibold">{formatPrice(money.revenue)}</div>
          <div className="text-xs text-stone-500">{money.orders} הזמנות, אחרי זיכויי חוסר</div></div>
        <div className={tile}><div className="text-xs text-stone-500">מתוכן תוספות</div><div className="text-lg font-semibold">{formatPrice(money.surcharges)}</div></div>
        <div className={tile}><div className="text-xs text-stone-500">ספק השבוע: מכירות / עלות</div>
          <div className="text-lg font-semibold">{formatPrice(money.weeklySales)} / {formatPrice(money.weeklyCost)}</div></div>
        <div className={tile}><div className="text-xs text-stone-500">פער לקופה (ספק השבוע)</div>
          <div className={`text-lg font-semibold ${money.weeklyGap < 0 ? "text-red-700" : "text-green-700"}`}>{formatPrice(money.weeklyGap)}</div>
          <div className="text-xs text-stone-500">מלאי {formatPrice(money.stockSales)} · עודפים {formatPrice(money.surplusSales)}</div></div>
      </section>

      <div className="no-print flex items-center gap-2 flex-wrap">
        <RegisterSurplusButton roundId={round.id} count={surplusCount} />
        <Link href="/woadmin/surplus" className="text-sm text-green-800 underline">לרשימת העודפים</Link>
      </div>

      <SupplierSheet plans={plans} stock={stock} host={host} pickupDate={round.pickupDate} detailed />
      <p className="text-xs text-stone-500">
        רשימת מוצרי המלאי היא גם הדוח &quot;להשלמת מלאי&quot;: כמה הוזמן מכל מוצר. מוצר שלא הושלם מסמנים כחוסר בהזמנה, והלקוח מזוכה אוטומטית.
      </p>
    </main>
  );
}
