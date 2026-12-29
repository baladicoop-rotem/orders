import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ROUND_DATE_COOKIE, dateKey, formatPrice, resolveRoundDateParam, roundDateLabel } from "@/lib/types";
import WhatsAppSendButton from "@/components/WhatsAppSendButton";
import { waLink } from "@/lib/whatsapp";
import { buildSupplierWhatsAppText, getSupplierOrderSummary } from "@/lib/reports";
import RoundDateSelect from "@/components/RoundDateSelect";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

export default async function SuppliersWhatsAppPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  const dates = (await sql`
    SELECT DISTINCT o.delivery_date, r.slug AS round_slug
    FROM orders o JOIN round_types r ON r.id = o.round_type_id
    WHERE o.delivery_date IS NOT NULL
    ORDER BY o.delivery_date DESC LIMIT 20`) as { delivery_date: string; round_slug: string }[];
  const cookieDate = cookies().get(ROUND_DATE_COOKIE)?.value;
  const selectedDate = resolveRoundDateParam(searchParams.date, cookieDate, dates);
  const selectedRoundSlug = dates.find((d) => dateKey(d.delivery_date) === selectedDate)?.round_slug || "regular";

  if (!selectedDate) {
    return (
      <main>
        <h1 className="text-2xl font-bold mb-4">שליחת הזמנה בווטסאפ לספקים</h1>
        <p className="text-stone-500">אין עדיין הזמנות במערכת.</p>
      </main>
    );
  }

  const { supplierGroups, deductions, phones, namesAr } = await getSupplierOrderSummary(selectedDate);
  const rows = Array.from(supplierGroups.entries()).filter(([name]) => phones.get(name));

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h1 className="text-2xl font-bold">שליחת הזמנה בווטסאפ לספקים — {roundDateLabel(selectedDate, selectedRoundSlug)}</h1>
        <RoundDateSelect
          value={selectedDate}
          basePath="/woadmin/reports/suppliers/whatsapp"
          options={dates.map((d) => ({
            value: dateKey(d.delivery_date),
            label: roundDateLabel(dateKey(d.delivery_date), d.round_slug),
          }))}
        />
      </div>

      <p className="text-stone-500 text-sm mb-4">
        {rows.length} ספקים עם מספר טלפון. לחצו &quot;שליחה בווטסאפ&quot; ליד כל ספק — זה פותח את ווטסאפ עם
        פירוט ההזמנה שלו מוכן, ורק צריך ללחוץ שליחה שם.
      </p>

      <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-right">
            <tr>
              <th className="p-3">ספק</th>
              <th className="p-3">טלפון</th>
              <th className="p-3">מוצרים</th>
              <th className="p-3">לתשלום</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([supplier, supplierRows]) => {
              const grossTotal = supplierRows.reduce((s, r) => s + Number(r.total_amount), 0);
              const deduction = deductions.get(supplier) || { auto: 0, manual: 0, notes: "" };
              const netTotal = grossTotal - deduction.auto - deduction.manual;
              const phone = phones.get(supplier)!;
              return (
                <tr key={supplier} className="border-t border-stone-100">
                  <td className="p-3 font-medium">{supplier}</td>
                  <td className="p-3" dir="ltr">{phone}</td>
                  <td className="p-3">{supplierRows.length}</td>
                  <td className="p-3 whitespace-nowrap">{formatPrice(netTotal)}</td>
                  <td className="p-3">
                    <WhatsAppSendButton
                      link={waLink(phone, buildSupplierWhatsAppText(selectedDate, supplier, namesAr.get(supplier) || "", supplierRows as Row[], deduction))}
                    />
                  </td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-stone-400">
                  אין ספקים עם מספר טלפון בסבב זה
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
