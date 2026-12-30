import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { TRANSACTION_LABELS, formatDay, formatPrice } from "@/lib/format";
import { accountStatement, statementText } from "@/lib/customers";
import { waLink } from "@/lib/whatsapp";
import { dateKey } from "@/lib/types";
import CustomerDetailsForm from "@/components/admin/CustomerDetailsForm";
import CustomerAccountPanel from "@/components/admin/CustomerAccountPanel";
import DutyProfileForm from "@/components/admin/DutyProfileForm";

export const dynamic = "force-dynamic";

const day = (d: unknown) => formatDay(dateKey(d));
const whenOf = (pickup: unknown, created: unknown) => (pickup ? day(pickup) : formatDay(new Date(created as string).toISOString()));

// Customer card (spec 4.3): details, contacts, balance and full ledger with a
// running balance, orders, duty slots, actions.
export default async function CustomerPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const [rows, contacts, ledger, orders, duty, profileRows, weeklySuppliers] = await Promise.all([
    sql`SELECT c.*, m.name AS merged_into_name FROM customers c LEFT JOIN customers m ON m.id = c.merged_into_id WHERE c.id = ${id}`,
    sql`SELECT id, kind, value FROM customer_contacts WHERE customer_id = ${id} ORDER BY kind, id`,
    sql`
      SELECT t.id, t.type, t.amount, t.note, t.created_by, t.created_at, t.into_wallet, r.pickup_date, o.order_number, o.id AS order_id
      FROM customer_transactions t
      LEFT JOIN rounds r ON r.id = t.round_id LEFT JOIN orders o ON o.id = t.order_id
      WHERE t.customer_id = ${id}
      ORDER BY COALESCE(r.pickup_date, t.created_at::date), t.id`,
    sql`
      SELECT o.id, o.order_number, o.total_amount, r.pickup_date
      FROM orders o JOIN rounds r ON r.id = o.round_id
      WHERE o.customer_id = ${id} ORDER BY r.pickup_date DESC`,
    sql`
      SELECT s.kind, r.pickup_date, s.is_tentative, s.confirmed_at
      FROM duty_slots s JOIN rounds r ON r.id = s.round_id
      WHERE s.customer_id = ${id} OR s.partner_customer_id = ${id}
      ORDER BY r.pickup_date DESC LIMIT 20`,
    sql`SELECT * FROM duty_profiles WHERE customer_id = ${id}`,
    sql`SELECT id, name FROM suppliers WHERE is_weekly AND is_active ORDER BY sort_order, id`,
  ]);
  const prof = profileRows[0];
  const c = rows[0];
  if (!c) notFound();

  type LedgerRow = {
    id: number; type: string; amount: string; note: string; created_by: string; created_at: Date;
    into_wallet: boolean; pickup_date: Date | null; order_number: number | null; order_id: number | null;
  };
  let running = 0;
  const withRunning = (ledger as LedgerRow[]).map((t) => {
    running = Math.round((running + Number(t.amount)) * 100) / 100;
    return { ...t, running };
  });
  const balance = running;
  // Money they put into the wallet and haven't had back: part of the balance (spec 4.12).
  const walletOwed = Math.round(
    (ledger as LedgerRow[]).filter((t) => t.type === "wallet_deposit" || t.type === "wallet_repayment").reduce((s, t) => s + Number(t.amount), 0) * 100,
  ) / 100;
  const { recent } = await accountStatement(id);
  const whatsappHref = c.phone ? waLink(c.phone, statementText(c.name, balance, recent)) : null;

  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">{c.name}</h1>
        <Link href="/woadmin/customers" className="text-sm text-teal-800 hover:underline">← כל הלקוחות</Link>
      </div>
      {c.merged_into_id && (
        <p className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-sm">
          הלקוח אוחד לתוך <Link className="underline" href={`/woadmin/customers/${c.merged_into_id}`}>{c.merged_into_name}</Link>.
        </p>
      )}
      <div className={`rounded-xl px-4 py-3 text-lg font-semibold ${balance < 0 ? "bg-red-50 text-red-800" : balance > 0 ? "bg-teal-50 text-teal-800" : "bg-stone-100"}`}>
        {balance < 0 ? `חוב: ${formatPrice(-balance)}` : balance > 0 ? `זכות: ${formatPrice(balance)}` : "יתרה מאופסת"}
        {walletOwed > 0 && (
          <span className="block text-sm font-normal">
            מתוכה {formatPrice(walletOwed)} שהוסיף/ה לארנק ועוד לא הוחזרו (<Link className="underline" href="/woadmin/wallet">לארנק</Link>)
          </span>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <CustomerDetailsForm
          initial={{
            id, name: c.name, phone: c.phone, email: c.email, address: c.address, notes: c.notes,
            on_mailing_list: c.on_mailing_list, is_duty_participant: c.is_duty_participant, status: c.status,
          }}
        />
        <CustomerAccountPanel
          customerId={id}
          customerName={c.name}
          contacts={contacts.map((x) => ({ id: x.id, kind: x.kind, value: x.value }))}
          hasEmail={Boolean(c.email)}
          whatsappHref={whatsappHref}
        />
      </div>

      <section className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <h2 className="font-semibold p-3">תנועות בחשבון</h2>
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-stone-500">
            <tr>
              <th className="text-right p-2">תאריך</th>
              <th className="text-right p-2">סוג</th>
              <th className="text-right p-2">פרטים</th>
              <th className="text-right p-2">סכום</th>
              <th className="text-right p-2">יתרה</th>
              <th className="text-right p-2">נרשם ע״י</th>
            </tr>
          </thead>
          <tbody>
            {[...withRunning].reverse().map((t) => (
              <tr key={t.id} className="border-t border-stone-100">
                <td className="p-2">{whenOf(t.pickup_date, t.created_at)}</td>
                <td className="p-2">{TRANSACTION_LABELS[t.type] || t.type}{t.into_wallet ? " (לארנק)" : ""}</td>
                <td className="p-2">
                  {t.order_id && <Link className="text-teal-800 hover:underline" href={`/woadmin/orders/${t.order_id}`}>הזמנה {t.order_number}</Link>}
                  {t.order_id && t.note ? " · " : ""}{t.note}
                </td>
                <td className="p-2" dir="ltr">{formatPrice(Number(t.amount))}</td>
                <td className={`p-2 ${t.running < 0 ? "text-red-700" : ""}`} dir="ltr">{formatPrice(t.running)}</td>
                <td className="p-2 text-stone-500 text-xs">{t.created_by}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!ledger.length && <p className="p-3 text-stone-500 text-sm">אין תנועות.</p>}
      </section>

      <div className="grid md:grid-cols-2 gap-4 items-start">
        <section className="bg-white rounded-xl border border-stone-200 p-3">
          <h2 className="font-semibold mb-2">הזמנות ({orders.length})</h2>
          <ul className="text-sm space-y-1">
            {orders.map((o) => (
              <li key={o.id}>
                <Link className="text-teal-800 hover:underline" href={`/woadmin/orders/${o.id}`}>#{o.order_number}</Link>{" "}
                {day(o.pickup_date)} · {formatPrice(Number(o.total_amount))}
              </li>
            ))}
          </ul>
        </section>
        <section className="bg-white rounded-xl border border-stone-200 p-3">
          <h2 className="font-semibold mb-2">תורנויות</h2>
          <div className="mb-3">
            <DutyProfileForm
              customerId={id}
              weeklySuppliers={weeklySuppliers.map((s) => ({ id: s.id as number, name: s.name as string }))}
              initial={
                prof
                  ? {
                      roles: prof.roles || [],
                      supplierIds: (prof.supplier_ids || []).map(Number),
                      availabilityNotes: prof.availability_notes,
                      desiredFrequency: prof.desired_frequency,
                      rosterStatus: prof.roster_status,
                      distributionAddress: prof.distribution_address,
                    }
                  : null
              }
            />
          </div>
          {duty.length ? (
            <ul className="text-sm space-y-1">
              {duty.map((d, i) => (
                <li key={i}>
                  {day(d.pickup_date)} · {d.kind === "transport" ? "הובלה" : "אירוח"}
                  {d.is_tentative ? " (לא סופי)" : ""}{d.confirmed_at ? " · אושר" : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-500">אין.</p>
          )}
        </section>
      </div>
    </main>
  );
}
