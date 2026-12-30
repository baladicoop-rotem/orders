// "החשבון שלי" (spec 3.5): balance, ledger, order history, and editing the
// open round's order until it closes. Links to "התורנויות שלי" (/account/duty) and, during their week, the duty screens.
import Link from "next/link";
import { sql } from "@/lib/db";
import { getAccountCustomerId } from "@/lib/account";
import { getBalance, getCustomer, getOpenRound } from "@/lib/shop";
import { getExistingLines, getOrderFor } from "@/lib/orders";
import { currentDutyRounds } from "@/lib/duty";
import { dateKey } from "@/lib/types";
import { TRANSACTION_LABELS, formatCloseTime, formatDay, formatPickupDate, formatPrice } from "@/lib/format";
import AccountLogin from "@/components/AccountLogin";
import { AccountLogoutButton, CancelOrderButton, EditOrderButton } from "@/components/AccountActions";

export const dynamic = "force-dynamic";

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

function BalanceText({ amount }: { amount: number }) {
  if (amount > 0) return <span className="text-basil-800">זכות {formatPrice(amount)}</span>;
  if (amount < 0) return <span className="text-tomato-700">חוב {formatPrice(-amount)}</span>;
  return <span>{formatPrice(0)}</span>;
}

export default async function AccountPage() {
  const customerId = getAccountCustomerId();
  const customer = customerId ? await getCustomer(customerId) : null;

  if (!customer) {
    return (
      <main className="max-w-md mx-auto p-6 mt-12">
        <h1 className="font-display text-2xl font-medium mb-2 text-center">החשבון שלי</h1>
        <p className="text-ink-600 text-center mb-6">יתרה, הזמנות, ועריכת ההזמנה של השבוע.</p>
        <AccountLogin />
        <p className="text-center mt-6">
          <Link href="/" className="text-basil-700 underline">
            חזרה לחנות
          </Link>
        </p>
      </main>
    );
  }

  const [balance, round, duty, txRows, orderRows] = await Promise.all([
    getBalance(customer.id),
    getOpenRound(),
    currentDutyRounds(customer.id),
    sql`
      SELECT t.id, t.type, t.amount, t.note, t.created_at, r.pickup_date, o.order_number
      FROM customer_transactions t
      LEFT JOIN rounds r ON r.id = t.round_id
      LEFT JOIN orders o ON o.id = t.order_id
      WHERE t.customer_id = ${customer.id}
      ORDER BY COALESCE(r.pickup_date, t.created_at::date), t.created_at, t.id`,
    sql`
      SELECT o.id, o.order_number, o.surcharge, o.total_amount, o.notes, r.pickup_date,
             COALESCE(json_agg(json_build_object(
               'name', i.product_name_he, 'qty', i.quantity, 'price', i.unit_price, 'supplied', i.supplied_quantity
             ) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
      FROM orders o JOIN rounds r ON r.id = o.round_id
      LEFT JOIN order_items i ON i.order_id = o.id
      WHERE o.customer_id = ${customer.id}
      GROUP BY o.id, r.pickup_date
      ORDER BY r.pickup_date DESC`,
  ]);

  const openOrder = round?.isOrderable ? await getOrderFor(round.id, customer.id) : null;
  const openLines = openOrder && round ? await getExistingLines(round, openOrder.id) : [];
  const canCancel = openLines.length > 0 && !openLines.some((l) => l.frozen);

  // Running balance, oldest first, then shown newest first.
  let running = 0;
  const ledger = txRows
    .map((t) => {
      running = Math.round((running + Number(t.amount)) * 100) / 100;
      return {
        id: t.id as number,
        date: t.pickup_date ? dateKey(t.pickup_date) : iso(t.created_at),
        label: TRANSACTION_LABELS[t.type as string] || (t.type as string),
        detail: [t.order_number ? `הזמנה ${t.order_number}` : "", t.note as string].filter(Boolean).join(" · "),
        amount: Number(t.amount),
        running,
      };
    })
    .reverse();

  type Item = { name: string; qty: number; price: number; supplied: number | null };

  return (
    <main className="max-w-2xl mx-auto p-4 pb-16">
      <div className="flex justify-between items-center my-4">
        <Link href="/" className="text-basil-700 text-sm underline">
          לחנות
        </Link>
        <AccountLogoutButton />
      </div>
      <h1 className="font-display text-2xl font-medium mb-1">שלום {customer.name}</h1>
      {customer.status === "pending" && (
        <p className="text-sm text-ink-600 mb-2">החשבון חדש וממתין לאישור הצוות. אפשר להזמין כרגיל.</p>
      )}

      <section className="bg-paper-light rounded-xl border border-basil-200 p-4 my-4 text-center">
        <div className="text-sm text-ink-600">יתרה נוכחית</div>
        <div className="text-3xl font-bold mt-1">
          <BalanceText amount={balance} />
        </div>
        {balance < 0 && <div className="text-sm text-ink-600 mt-1">התשלום במזומן, בזמן האיסוף.</div>}
      </section>

      <p className="my-3">
        <Link href="/account/duty" className="text-basil-700 underline">התורנויות שלי והרשמה לתורנות</Link>
      </p>

      {duty.length > 0 && (
        <section className="bg-paper-light rounded-xl border border-basil-200 p-4 my-4">
          <h2 className="font-display text-lg font-medium mb-2">התורנות שלי השבוע</h2>
          <ul className="text-sm space-y-1">
            {duty.flatMap((d) =>
              d.kinds.map((k) => (
                <li key={`${d.roundId}:${k}`}>
                  {k === "host" ? "אירוח" : "הובלה"} ב{formatPickupDate(dateKey(d.pickupDate))} ·{" "}
                  {k === "host" ? (
                    <Link href={`/duty/${d.roundId}/distribution`} className="text-basil-700 underline">יום החלוקה</Link>
                  ) : (
                    <Link href={`/duty/${d.roundId}/supplier`} className="text-basil-700 underline">מה לאסוף מהספק</Link>
                  )}
                  {" · "}
                  <Link href={`/duty/${d.roundId}/wallet`} className="text-basil-700 underline">הארנק</Link>
                </li>
              )),
            )}
          </ul>
        </section>
      )}

      {round?.isOrderable && (
        <section className="bg-paper-light rounded-xl border-2 border-basil-600 p-4 my-4">
          <h2 className="font-display text-lg font-medium mb-1">ההזמנה לסבב הקרוב</h2>
          <p className="text-sm text-ink-600 mb-3">
            איסוף ב{formatPickupDate(round.pickupDate)} · אפשר לערוך עד {formatCloseTime(round.closesAt)}
          </p>
          {openOrder ? (
            <>
              <p className="mb-2">
                הזמנה מס&apos; <b>{openOrder.orderNumber}</b>
              </p>
              <ul className="text-sm mb-3">
                {openLines.map((l) => (
                  <li key={l.key}>
                    {l.name} × {l.quantity} · {formatPrice(l.unitPrice * l.quantity)}
                    {l.frozen && <span className="text-ink-600"> (נסגר אצל הספק)</span>}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-3">
                <EditOrderButton />
                {canCancel && <CancelOrderButton orderNumber={openOrder.orderNumber} />}
              </div>
            </>
          ) : (
            <Link href="/" className="inline-block bg-basil-700 text-paper-light rounded-lg px-4 py-2">
              להזמנה לסבב הזה
            </Link>
          )}
        </section>
      )}

      <section className="my-6">
        <h2 className="font-display text-lg font-medium border-b-2 border-tomato-600 pb-1 mb-3">ההזמנות שלי</h2>
        {!orderRows.length && <p className="text-ink-600 text-sm">עוד אין הזמנות.</p>}
        <ul className="space-y-2">
          {orderRows.map((o) => {
            const items = (typeof o.items === "string" ? JSON.parse(o.items) : o.items) as Item[];
            return (
              <li key={o.id as number} className="bg-paper-light rounded-lg border border-basil-200">
                <details>
                  <summary className="p-3 cursor-pointer flex justify-between gap-2">
                    <span>
                      {formatPickupDate(dateKey(o.pickup_date))} · הזמנה {o.order_number as number}
                    </span>
                    <span className="font-semibold">{formatPrice(Number(o.total_amount))}</span>
                  </summary>
                  <ul className="px-3 pb-3 text-sm space-y-0.5">
                    {items.map((i, idx) => (
                      <li key={idx}>
                        {i.name} × {i.qty} · {formatPrice(Number(i.price) * i.qty)}
                        {i.supplied != null && i.supplied < i.qty && (
                          <span className="text-tomato-700"> (סופקו {i.supplied})</span>
                        )}
                      </li>
                    ))}
                    {Number(o.surcharge) > 0 && <li>תוספת — לא משתתף/ת בתורנות · {formatPrice(Number(o.surcharge))}</li>}
                    {o.notes && <li className="text-ink-600">הערות: {o.notes as string}</li>}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="my-6">
        <h2 className="font-display text-lg font-medium border-b-2 border-tomato-600 pb-1 mb-3">תנועות בחשבון</h2>
        {!ledger.length && <p className="text-ink-600 text-sm">עוד אין תנועות.</p>}
        {ledger.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-ink-600">
                  <th className="py-1 font-normal">תאריך</th>
                  <th className="py-1 font-normal">תנועה</th>
                  <th className="py-1 font-normal text-left">סכום</th>
                  <th className="py-1 font-normal text-left">יתרה</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((t) => (
                  <tr key={t.id} className="border-t border-basil-100">
                    <td className="py-1 whitespace-nowrap">{formatDay(t.date)}</td>
                    <td className="py-1">
                      {t.label}
                      {t.detail && <span className="text-ink-600"> · {t.detail}</span>}
                    </td>
                    <td className="py-1 text-left whitespace-nowrap" dir="ltr">
                      {t.amount > 0 ? "+" : t.amount < 0 ? "−" : ""}
                      {formatPrice(Math.abs(t.amount))}
                    </td>
                    <td className="py-1 text-left whitespace-nowrap">
                      <BalanceText amount={t.running} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
