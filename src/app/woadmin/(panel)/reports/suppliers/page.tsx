import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ROUND_DATE_COOKIE, dateKey, formatPrice, resolveRoundDateParam, roundDateLabel } from "@/lib/types";
import Link from "next/link";
import PrintButton from "@/components/PrintButton";
import SupplierDeductionInput from "@/components/SupplierDeductionInput";
import WhatsAppSendButton from "@/components/WhatsAppSendButton";
import { waLink } from "@/lib/whatsapp";
import { buildSupplierWhatsAppText, getSupplierOrderSummary } from "@/lib/reports";
import { getSessionRole } from "@/lib/auth";
import RoundDateSelect from "@/components/RoundDateSelect";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

export default async function SuppliersReportPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  const role = await getSessionRole();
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
        <h1 className="text-2xl font-bold mb-4">דו&quot;ח ספקים</h1>
        <p className="text-stone-500">אין עדיין הזמנות במערכת.</p>
      </main>
    );
  }

  const [{ supplierGroups, deductions, phones, namesAr }, orders] = await Promise.all([
    getSupplierOrderSummary(selectedDate),
    sql`
      SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount), 0) AS total
      FROM orders WHERE delivery_date = ${selectedDate}`,
  ]);

  const supplierNetTotals = Array.from(supplierGroups.entries()).map(([supplier, rows]) => {
    const gross = rows.reduce((s, r) => s + Number(r.total_amount), 0);
    const d = deductions.get(supplier) || { auto: 0, manual: 0, notes: "" };
    return { supplier, net: gross - d.auto - d.manual };
  });
  const grandTotal = supplierNetTotals.reduce((s, r) => s + r.net, 0);

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4 no-print">
        <h1 className="text-2xl font-bold">דו&quot;ח ספקים — {roundDateLabel(selectedDate, selectedRoundSlug)}</h1>
        <div className="flex gap-2">
          <RoundDateSelect
            value={selectedDate}
            basePath="/woadmin/reports/suppliers"
            options={dates.map((d) => ({
              value: dateKey(d.delivery_date),
              label: roundDateLabel(dateKey(d.delivery_date), d.round_slug),
            }))}
          />
          <Link
            href={`/woadmin/reports/suppliers/whatsapp?date=${selectedDate}`}
            className="bg-[#25D366] hover:bg-[#1ebe57] text-white rounded-lg px-3 py-1.5 text-sm"
          >
            שליחה בווטסאפ לספקים
          </Link>
          <PrintButton />
        </div>
      </div>

      <p className="mb-6 font-medium">
        {(orders[0].n as number)} הזמנות · סה&quot;כ {formatPrice(Number(orders[0].total))}
      </p>

      {Array.from(supplierGroups.entries()).map(([supplier, rows]) => {
        const grossTotal = rows.reduce((s, r) => s + Number(r.total_amount), 0);
        const deduction = deductions.get(supplier) || { auto: 0, manual: 0, notes: "" };
        const netTotal = grossTotal - deduction.auto - deduction.manual;
        const phone = phones.get(supplier) || "";
        return (
          <div key={supplier} className="mb-4">
            {supplierGroups.size > 1 && (
              <h3 className="font-bold mb-1 flex items-center gap-2 flex-wrap">
                <span>{supplier}</span>
                {phone && (
                  <span className="no-print">
                    <WhatsAppSendButton
                      link={waLink(phone, buildSupplierWhatsAppText(selectedDate, supplier, namesAr.get(supplier) || "", rows as Row[], deduction))}
                    />
                  </span>
                )}
              </h3>
            )}
            <table className="w-full text-sm bg-white rounded-xl border border-stone-200">
              <thead className="bg-stone-50 text-right">
                <tr>
                  <th className="p-2">מוצר</th>
                  <th className="p-2">שם בערבית</th>
                  <th className="p-2 w-24">כמות</th>
                  <th className="p-2 w-28">סכום</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t border-stone-100">
                    <td className="p-2">{r.product_name_he as string}</td>
                    <td className="p-2 text-stone-500">{r.product_name_ar as string}</td>
                    <td className="p-2 font-bold">{r.total_qty as number}</td>
                    <td className="p-2">{formatPrice(Number(r.total_amount))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                {deduction.auto > 0 && (
                  <tr className="border-t border-stone-200 text-stone-500">
                    <td className="p-2" colSpan={3}>קיזוז אריזות (אוטומטי)</td>
                    <td className="p-2">-{formatPrice(deduction.auto)}</td>
                  </tr>
                )}
                {deduction.manual !== 0 && (
                  <tr className="border-t border-stone-200 text-stone-500">
                    <td className="p-2" colSpan={3}>
                      {deduction.manual > 0 ? "קיזוז נוסף" : "תוספת"}
                      {deduction.notes && ` — ${deduction.notes}`}
                    </td>
                    <td className="p-2">
                      {deduction.manual > 0 ? "-" : "+"}
                      {formatPrice(Math.abs(deduction.manual))}
                    </td>
                  </tr>
                )}
                <tr className="border-t-2 border-stone-300 font-bold">
                  <td className="p-2" colSpan={3}>סה&quot;כ לתשלום לספק</td>
                  <td className="p-2 text-green-800">{formatPrice(netTotal)}</td>
                </tr>
              </tfoot>
            </table>
            {role?.isAdmin && (
              <div className="mt-1">
                <SupplierDeductionInput
                  deliveryDate={selectedDate}
                  supplierName={supplier}
                  amount={deduction.manual}
                  notes={deduction.notes}
                  autoAmount={deduction.auto}
                />
              </div>
            )}
          </div>
        );
      })}
      {supplierNetTotals.length > 0 && (
        <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto mt-6">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-right">
              <tr>
                <th className="p-3">ספק</th>
                <th className="p-3">סכום לתשלום</th>
              </tr>
            </thead>
            <tbody>
              {supplierNetTotals.map(({ supplier, net }) => (
                <tr key={supplier} className="border-t border-stone-100">
                  <td className="p-3 font-medium">{supplier}</td>
                  <td className="p-3 font-bold text-green-800">{formatPrice(net)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-stone-300 font-bold">
                <td className="p-3">סה&quot;כ לתשלום לכל הספקים</td>
                <td className="p-3 text-green-800">{formatPrice(grandTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </main>
  );
}
