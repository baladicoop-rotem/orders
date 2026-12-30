// Dashboard (spec 4.1): the current round at a glance, and what needs doing.
import Link from "next/link";
import { sql } from "@/lib/db";
import { defaultRoundId, israelToday, refreshRoundStatuses } from "@/lib/rounds";
import { ROUND_STATUS_LABELS, formatDay, formatPrice } from "@/lib/format";
import { dateKey } from "@/lib/types";
import { getSupplierPlans } from "@/lib/purchasing";
import { currentHolder, nextTransportOutlook } from "@/lib/wallet";

export const dynamic = "force-dynamic";

const tile = "bg-white rounded-xl border border-stone-200 p-3";

export default async function DashboardPage() {
  await refreshRoundStatuses();
  const today = israelToday();
  const currentId = await defaultRoundId();
  const [current, unlocked, upcoming, balances, pending] = await Promise.all([
    currentId
      ? sql`
          SELECT r.id, r.pickup_date, r.status,
                 COUNT(o.id)::int AS orders, COALESCE(SUM(o.total_amount), 0) AS total, COALESCE(SUM(o.surcharge), 0) AS surcharges
          FROM rounds r LEFT JOIN orders o ON o.round_id = r.id WHERE r.id = ${currentId} GROUP BY r.id`
      : Promise.resolve([]),
    sql`SELECT id, pickup_date FROM rounds WHERE pickup_date < ${today}::date AND status <> 'locked' ORDER BY pickup_date`,
    sql`
      SELECT r.id, r.pickup_date,
             ARRAY(SELECT kind FROM duty_slots s WHERE s.round_id = r.id AND s.customer_id IS NOT NULL) AS filled
      FROM rounds r WHERE r.pickup_date >= ${today}::date ORDER BY r.pickup_date LIMIT 1`,
    sql`
      SELECT COALESCE(SUM(b) FILTER (WHERE b < 0), 0) AS debt, COALESCE(SUM(b) FILTER (WHERE b > 0), 0) AS credit
      FROM (SELECT SUM(amount) AS b FROM customer_transactions GROUP BY customer_id) x`,
    sql`SELECT COUNT(*)::int AS n FROM customers WHERE status = 'pending' AND merged_into_id IS NULL`,
  ]);
  const c = current[0];
  const supplierCost = c ? (await getSupplierPlans(c.id)).reduce((t, p) => t + p.cost, 0) : 0;
  const [outlook, holder] = await Promise.all([nextTransportOutlook(), currentHolder()]);
  const next = upcoming[0];
  const filled: string[] = next?.filled || [];
  const warnings: React.ReactNode[] = [];
  for (const r of unlocked) {
    warnings.push(
      <>
        הסבב של {formatDay(dateKey(r.pickup_date))} עוד לא סומן &quot;עודכן&quot;: יש לעדכן{" "}
        <Link className="underline" href={`/woadmin/accounts/shortages/${r.id}`}>חוסרים</Link> ו
        <Link className="underline" href={`/woadmin/accounts/intake/${r.id}`}>תשלומים</Link>, ואז{" "}
        <Link className="underline" href={`/woadmin/rounds/${r.id}`}>לנעול</Link>.
      </>,
    );
  }
  if (!next) {
    warnings.push(<>אין סבב לשבוע הבא. <Link className="underline" href="/woadmin/rounds/new">יצירת סבב</Link></>);
  } else {
    const missing = [!filled.includes("transport") && "מוביל/ה", !filled.includes("host") && "מארח/ת"].filter(Boolean);
    if (missing.length) warnings.push(<>חסרים {missing.join(" ו")} לסבב של {formatDay(dateKey(next.pickup_date))}.</>);
  }
  if (outlook.round && outlook.round.need > 0) {
    warnings.push(
      <>
        בארנק חסרים {formatPrice(outlook.round.need)} לתשלום לספק ב{formatDay(outlook.round.pickupDate)}.{" "}
        <Link className="underline" href="/woadmin/wallet">לארנק</Link>
      </>,
    );
  }
  if (pending[0].n) {
    warnings.push(<><Link className="underline" href="/woadmin/customers?f=pending">{pending[0].n} לקוחות חדשים</Link> ממתינים לאישור.</>);
  }

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">לוח בקרה</h1>
      {warnings.length > 0 && (
        <ul className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1 text-sm list-disc pr-5">
          {warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}
      {c ? (
        <section className="space-y-2">
          <h2 className="font-semibold">
            <Link className="hover:underline" href={`/woadmin/rounds/${c.id}`}>סבב {formatDay(dateKey(c.pickup_date))}</Link>
            <span className="text-sm text-stone-500 font-normal"> · {ROUND_STATUS_LABELS[c.status] || c.status}</span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className={tile}><div className="text-xs text-stone-500">הזמנות</div><div className="text-xl font-semibold">{c.orders}</div></div>
            <div className={tile}><div className="text-xs text-stone-500">סכום כולל</div><div className="text-xl font-semibold">{formatPrice(Number(c.total))}</div></div>
            <div className={tile}><div className="text-xs text-stone-500">סך תוספות</div><div className="text-xl font-semibold">{formatPrice(Number(c.surcharges))}</div></div>
            <Link href={`/woadmin/purchasing?round=${c.id}`} className={tile}><div className="text-xs text-stone-500">לתשלום לספק</div><div className="text-xl font-semibold">{formatPrice(supplierCost)}</div></Link>
            <div className={`${tile} flex flex-col gap-1 text-sm`}>
              <Link className="text-teal-800 underline" href={`/woadmin/orders?round=${c.id}`}>להזמנות</Link>
              <Link className="text-teal-800 underline" href={`/woadmin/accounts/intake/${c.id}`}>קליטת תשלומים</Link>
              <Link className="text-teal-800 underline" href={`/woadmin/reports?round=${c.id}`}>דוחות ויום החלוקה</Link>
            </div>
          </div>
        </section>
      ) : (
        <p className="text-stone-500">עוד אין סבבים. <Link className="underline" href="/woadmin/rounds/new">יצירת סבב ראשון</Link></p>
      )}
      <section className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-2xl">
        <Link href="/woadmin/wallet" className={tile}>
          <div className="text-xs text-stone-500">יתרת הארנק</div>
          <div className="text-xl font-semibold">{formatPrice(outlook.balance)}</div>
          <div className="text-xs text-stone-500">{holder ? `אצל ${holder.name}` : "לא נרשם אצל מי"}</div>
        </Link>
        <Link href="/woadmin/accounts/balances" className={tile}>
          <div className="text-xs text-stone-500">סך חובות לקוחות</div>
          <div className="text-xl font-semibold text-red-700">{formatPrice(-Number(balances[0].debt))}</div>
        </Link>
        <Link href="/woadmin/accounts/balances" className={tile}>
          <div className="text-xs text-stone-500">סך זכויות לקוחות</div>
          <div className="text-xl font-semibold text-teal-700">{formatPrice(Number(balances[0].credit))}</div>
        </Link>
      </section>
    </main>
  );
}
