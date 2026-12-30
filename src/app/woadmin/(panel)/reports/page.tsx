// Reports for a round (spec 5) and distribution-day tools (spec 4.8): the
// printable sheets, the money summary, the group's secret-link summary, the
// morning message, and the orderers to add to the week's group.
import Link from "next/link";
import { defaultRoundId, listRounds } from "@/lib/rounds";
import { getOrderers, morningMessage, roundHeader, summaryUrl } from "@/lib/distribution";
import { getRoundMoney } from "@/lib/purchasing";
import { formatPrice } from "@/lib/format";
import RoundSelect from "@/components/admin/RoundSelect";
import CopyButton from "@/components/admin/CopyButton";
import MessageEditor from "@/components/distribution/MessageEditor";
import OrderersList from "@/components/distribution/OrderersList";

export const dynamic = "force-dynamic";

const tile = "bg-white rounded-xl border border-stone-200 p-3";
const link = "border border-stone-300 rounded-lg px-3 py-1.5 bg-white hover:bg-stone-50 text-sm";

export default async function ReportsPage({ searchParams }: { searchParams: { round?: string } }) {
  const roundId = Number(searchParams.round) || (await defaultRoundId());
  const rounds = await listRounds(30);
  if (!roundId) return <p className="text-stone-500">אין סבבים.</p>;
  const [h, money, orderers, morning] = await Promise.all([
    roundHeader(roundId),
    getRoundMoney(roundId),
    getOrderers(roundId),
    morningMessage(roundId),
  ]);
  if (!h) return <p className="text-stone-500">הסבב לא נמצא.</p>;
  const q = `?round=${roundId}`;
  const locked = h.status === "locked";
  return (
    <main className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">דוחות</h1>
        <RoundSelect rounds={rounds} value={roundId} basePath="/woadmin/reports" />
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">להדפסה</h2>
        <div className="flex flex-wrap gap-2">
          <Link className={link} href={`/woadmin/reports/summary${q}`}>ריכוז הזמנות</Link>
          <Link className={link} href={`/woadmin/reports/labels${q}`}>מדבקות</Link>
          <Link className={link} href={`/woadmin/reports/pickup${q}`}>רשימת איסוף</Link>
          <Link className={link} href={`/woadmin/orders/items${q}`}>סיכום פר מוצר</Link>
          <Link className={link} href={`/woadmin/purchasing${q}`}>ריכוז לספק ולהשלמת מלאי</Link>
          <a className={link} href={`/api/admin/reports/summary-export${q}`}>ריכוז הזמנות CSV</a>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={link} href="/woadmin/surplus">עודפים</Link>
          <Link className={link} href="/woadmin/duty">לוח תורנויות</Link>
          <Link className={link} href="/woadmin/accounts/balances">יתרות לקוחות</Link>
          <Link className={link} href={`/woadmin/wallet${q}`}>היסטוריית הארנק</Link>
          <Link className={link} href={`/duty/${roundId}/distribution`}>מסך המארח/ת</Link>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">סיכום כספי לסבב</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={tile}><div className="text-xs text-stone-500">הכנסות מלקוחות (אחרי חוסרים)</div><div className="text-xl font-semibold">{formatPrice(money.revenue)}</div></div>
          <div className={tile}><div className="text-xs text-stone-500">מתוכן תוספות תורנות</div><div className="text-xl font-semibold">{formatPrice(money.surcharges)}</div></div>
          <div className={tile}><div className="text-xs text-stone-500">עלות לספק השבוע</div><div className="text-xl font-semibold">{formatPrice(money.weeklyCost)}</div></div>
          <div className={tile}>
            <div className="text-xs text-stone-500">פער לקופת הקואופ (ירקות)</div>
            <div className={`text-xl font-semibold ${money.weeklyGap < 0 ? "text-red-700" : "text-teal-700"}`}>{formatPrice(money.weeklyGap)}</div>
          </div>
          <div className={tile}><div className="text-xs text-stone-500">מכירות ירקות מהספק</div><div className="text-lg font-semibold">{formatPrice(money.weeklySales)}</div></div>
          <div className={tile}><div className="text-xs text-stone-500">מכירות מלאי</div><div className="text-lg font-semibold">{formatPrice(money.stockSales)}</div></div>
          <div className={tile}><div className="text-xs text-stone-500">מכירות עודפים</div><div className="text-lg font-semibold">{formatPrice(money.surplusSales)}</div></div>
          <div className={tile}><div className="text-xs text-stone-500">הזמנות</div><div className="text-lg font-semibold">{money.orders}</div></div>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">ריכוז ההזמנות לקבוצת השבוע</h2>
        {locked ? (
          <p className="text-sm text-stone-500">הסבב נעול, והקישור כבר לא פעיל.</p>
        ) : (
          <div className="flex gap-2 items-center flex-wrap text-sm">
            <CopyButton text={summaryUrl(h.summaryToken)} label="העתקת הקישור הסודי" />
            <a href={`/summary/${h.summaryToken}`} target="_blank" rel="noreferrer" className="text-teal-800 underline">פתיחה</a>
            <span className="text-stone-500">שמות, פירוט וסכום לתשלום, בלי טלפונים. מפסיק לעבוד כשהסבב ננעל.</span>
          </div>
        )}
      </section>

      <section className="space-y-2 max-w-xl">
        <h2 className="font-semibold">הודעת בוקר לקבוצת החלוקה</h2>
        <MessageEditor initial={morning} groupLink={h.groupLink} rows={4} />
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">מזמינים להוספה לקבוצת השבוע</h2>
        <OrderersList orderers={orderers} />
      </section>
    </main>
  );
}
