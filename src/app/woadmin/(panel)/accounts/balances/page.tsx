import Link from "next/link";
import { getSetting } from "@/lib/db";
import { getBalances } from "@/lib/accounts";
import { accountStatement, statementText } from "@/lib/customers";
import { formatDay, formatPrice } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";
import DebtReminderButton from "@/components/admin/DebtReminderButton";

export const dynamic = "force-dynamic";

// Balances report and debt reminders (spec 4.4).
export default async function BalancesPage() {
  const [rows, minSetting] = await Promise.all([getBalances(), getSetting("debt_reminder_min")]);
  const min = Number(minSetting) || 0;
  const debtors = rows.filter((r) => r.balance < 0 && -r.balance >= min);
  const debtorIds = new Set(debtors.map((d) => d.id));
  const links = new Map<number, string>(
    await Promise.all(
      debtors.filter((d) => d.phone).map(async (d) => {
        const { recent } = await accountStatement(d.id, 5);
        return [d.id, waLink(d.phone, statementText(d.name, d.balance, recent))] as [number, string];
      }),
    ),
  );

  return (
    <main className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">יתרות לקוחות</h1>
        <div className="flex gap-2 items-center flex-wrap">
          <DebtReminderButton count={debtors.filter((d) => d.email).length} />
          <a href="/api/admin/accounts/balances-export" className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm bg-white hover:bg-stone-50">ייצוא ל-CSV</a>
        </div>
      </div>
      <p className="text-sm text-stone-500">
        תזכורות נשלחות לחובות של {formatPrice(min)} ומעלה (אפשר לשנות בהגדרות). בווטסאפ: לחיצה על הקישור פותחת הודעה מוכנה.
      </p>
      <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-stone-500">
            <tr>
              <th className="text-right p-2">שם</th>
              <th className="text-right p-2">טלפון</th>
              <th className="text-right p-2">יתרה</th>
              <th className="text-right p-2">איסוף אחרון</th>
              <th className="p-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-stone-100">
                <td className="p-2"><Link className="text-green-800 hover:underline" href={`/woadmin/customers/${r.id}`}>{r.name}</Link></td>
                <td className="p-2" dir="ltr">{r.phone}</td>
                <td className={`p-2 ${r.balance < 0 ? "text-red-700" : "text-green-700"}`} dir="ltr">{formatPrice(r.balance)}</td>
                <td className="p-2">{r.lastPickup ? formatDay(r.lastPickup) : ""}</td>
                <td className="p-2">
                  {debtorIds.has(r.id) && links.get(r.id) && (
                    <a href={links.get(r.id)} target="_blank" rel="noreferrer" className="text-green-800 underline text-xs">תזכורת בווטסאפ</a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-3 text-stone-500 text-sm">לכל הלקוחות יתרה מאופסת.</p>}
      </div>
    </main>
  );
}
