// The supplier sheet (spec 4.10, 4.11): what to collect from each weekly
// supplier in whole purchase units and what to pay, the stock products to
// bring, and where to bring it all. Server component, shared by the admin
// purchasing page and the transporter's screen. `detailed` adds the
// per-product breakdown, supplier prices and surplus (admins only).
import type { PlanRow, StockLine, SupplierPlan } from "@/lib/purchasing";
import { supplierWhatsAppText } from "@/lib/purchasing";
import { formatPrice } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

function units(r: PlanRow) {
  if (!r.wholeUnitsOnly || r.purchased === r.consumption) return fmt(r.purchased);
  return `${fmt(r.purchased)} (צריכה ${fmt(r.consumption)})`;
}

export default function SupplierSheet({
  plans,
  stock,
  host,
  pickupDate,
  detailed,
}: {
  plans: SupplierPlan[];
  stock: StockLine[];
  host: { name: string; phone: string; address: string; partnerName: string; partnerPhone: string } | null;
  pickupDate: string;
  detailed: boolean;
}) {
  return (
    <div className="space-y-4">
      <section className="bg-white rounded-xl border border-stone-200 p-3">
        <h2 className="font-semibold mb-1">לאן מביאים</h2>
        {host ? (
          <p className="text-sm">
            {host.name} <span dir="ltr">{host.phone}</span>
            {host.partnerName && <> · {host.partnerName} <span dir="ltr">{host.partnerPhone}</span></>}
            <br />
            {host.address || <span className="text-stone-500">אין כתובת בכרטיס המארח/ת</span>}
          </p>
        ) : (
          <p className="text-sm text-stone-500">עוד אין מארח/ת לשבוע הזה.</p>
        )}
      </section>

      {plans.map((p) => (
        <section key={p.supplierName} className="bg-white rounded-xl border border-stone-200 p-3 space-y-2">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h2 className="font-semibold">{p.supplierName}</h2>
            {p.supplierPhone && (
              <a
                href={waLink(p.supplierPhone, supplierWhatsAppText(p, pickupDate))}
                target="_blank"
                rel="noreferrer"
                className="no-print border border-stone-300 rounded-lg px-3 py-1 text-sm bg-white hover:bg-stone-50"
              >
                שליחה לספק בווטסאפ
              </a>
            )}
          </div>
          <table className="w-full text-sm">
            <thead className="text-stone-500">
              <tr>
                <th className="text-right py-1">פריט</th>
                <th className="text-right py-1">לאיסוף</th>
                {detailed && <th className="text-right py-1">מחיר לספק</th>}
                <th className="text-right py-1">לתשלום</th>
                {detailed && <th className="text-right py-1">עודף</th>}
              </tr>
            </thead>
            <tbody>
              {p.rows.map((r) => (
                <tr key={r.key} className="border-t border-stone-100 align-top">
                  <td className="py-1">
                    {r.name}
                    {detailed && (
                      <div className="text-xs text-stone-500">{r.products.map((x) => `${x.name} × ${x.quantity}`).join(" · ")}</div>
                    )}
                  </td>
                  <td className="py-1 font-semibold">{units(r)}</td>
                  {detailed && <td className="py-1">{formatPrice(r.supplierPrice)}</td>}
                  <td className="py-1">{formatPrice(r.cost)}</td>
                  {detailed && <td className="py-1">{r.surplus ? `${r.surplus.name} × ${r.surplus.quantity}` : ""}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="font-semibold">סה״כ לתשלום לספק: {formatPrice(p.cost)}</p>
        </section>
      ))}
      {!plans.length && <p className="text-stone-500 text-sm">אין הזמנות מספק השבוע בסבב הזה.</p>}

      <section className="bg-white rounded-xl border border-stone-200 p-3">
        <h2 className="font-semibold mb-1">מוצרי מלאי להביא למארח/ת</h2>
        {stock.length ? (
          <table className="w-full text-sm">
            <tbody>
              {stock.map((s) => (
                <tr key={`${s.supplierName}:${s.name}`} className="border-t border-stone-100">
                  <td className="py-1">{s.name}</td>
                  <td className="py-1 text-stone-500">{s.supplierName}</td>
                  <td className="py-1 font-semibold">{s.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-stone-500">לא הוזמנו מוצרי מלאי.</p>
        )}
      </section>
    </div>
  );
}
