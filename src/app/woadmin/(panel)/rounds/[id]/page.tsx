import Link from "next/link";
import { notFound } from "next/navigation";
import { sql, getSetting } from "@/lib/db";
import { getAdminRound, getWeeklySuppliers, refreshRoundStatuses } from "@/lib/rounds";
import { ROUND_STATUS_LABELS, formatDay, formatPickupDate, formatPrice } from "@/lib/format";
import RoundForm from "@/components/admin/RoundForm";
import RoundActions from "@/components/admin/RoundActions";

export const dynamic = "force-dynamic";

export default async function RoundPage({ params }: { params: { id: string } }) {
  await refreshRoundStatuses();
  const id = Number(params.id);
  const round = await getAdminRound(id);
  if (!round) notFound();
  const [weekly, openDow, openTime, stats] = await Promise.all([
    getWeeklySuppliers(),
    getSetting("open_dow"),
    getSetting("open_time"),
    sql`
      SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount), 0) AS total, COALESCE(SUM(surcharge), 0) AS surcharges,
             COUNT(*) FILTER (WHERE last_edited_by = 'admin')::int AS admin_edited
      FROM orders WHERE round_id = ${id}`,
  ]);
  const s = stats[0];
  const locked = round.status === "locked";

  return (
    <main className="max-w-3xl space-y-4">
      <Link href="/woadmin/rounds" className="text-sm text-teal-700 hover:underline">
        → כל הסבבים
      </Link>
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">
          סבב {formatPickupDate(round.pickupDate)} {round.pickupDate.slice(0, 4)}
        </h1>
        <span className="bg-stone-100 rounded-full px-3 py-1 text-sm">{ROUND_STATUS_LABELS[round.status]}</span>
      </div>
      {locked && (
        <p className="text-sm text-stone-600">
          ננעל ב-{formatDay(round.lockedAt || "")} {round.lockedBy && `(${round.lockedBy})`}. תיקונים נעשים בתנועה ידנית
          בכרטיס הלקוח.
        </p>
      )}

      <section className="bg-white rounded-xl border border-stone-200 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
        <div>
          <div className="text-xs text-stone-500">הזמנות</div>
          <div className="text-xl font-bold">{s.n}</div>
        </div>
        <div>
          <div className="text-xs text-stone-500">סכום כולל</div>
          <div className="text-xl font-bold">{formatPrice(Number(s.total))}</div>
        </div>
        <div>
          <div className="text-xs text-stone-500">סך תוספות</div>
          <div className="text-xl font-bold">{formatPrice(Number(s.surcharges))}</div>
        </div>
        <div>
          <div className="text-xs text-stone-500">נערכו ע״י מנהל</div>
          <div className="text-xl font-bold">{s.admin_edited}</div>
        </div>
      </section>

      <section className="flex flex-wrap gap-2 text-sm">
        <Link href={`/woadmin/orders?round=${id}`} className="border border-stone-300 rounded-lg px-3 py-1.5 bg-white hover:bg-stone-50">
          הזמנות הסבב
        </Link>
        <Link href={`/woadmin/accounts/intake/${id}`} className="border border-stone-300 rounded-lg px-3 py-1.5 bg-white hover:bg-stone-50">
          קליטת תשלומים
        </Link>
        <Link href={`/woadmin/accounts/shortages/${id}`} className="border border-stone-300 rounded-lg px-3 py-1.5 bg-white hover:bg-stone-50">
          חוסרים
        </Link>
        <Link href={`/woadmin/orders/items?round=${id}`} className="border border-stone-300 rounded-lg px-3 py-1.5 bg-white hover:bg-stone-50">
          מי הזמין מה
        </Link>
        <Link href={`/woadmin/purchasing?round=${id}`} className="border border-stone-300 rounded-lg px-3 py-1.5 bg-white hover:bg-stone-50">
          רכש לספקים
        </Link>
        <Link href={`/woadmin/reports?round=${id}`} className="border border-stone-300 rounded-lg px-3 py-1.5 bg-white hover:bg-stone-50">
          דוחות ויום החלוקה
        </Link>
      </section>

      <section className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
        <h2 className="font-bold">סטטוס</h2>
        <RoundActions roundId={id} status={round.status} canDelete={s.n === 0 && !locked} />
      </section>

      <section className="bg-white rounded-xl border border-stone-200 p-4">
        <h2 className="font-bold mb-3">פרטי הסבב</h2>
        <RoundForm
          roundId={id}
          initial={round.draft}
          weeklySuppliers={weekly}
          openDow={openDow === "" ? 0 : Number(openDow)}
          openTime={openTime || "08:00"}
          readOnly={locked}
        />
      </section>
    </main>
  );
}
