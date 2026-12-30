// Printable distribution sheets (spec 5), shared by the admin reports and
// the host's duty screens. Server components.
import type { SheetRow } from "@/lib/distribution";
import { formatPrice } from "@/lib/format";

const qtyText = (i: SheetRow["items"][number]) =>
  i.supplied != null && i.supplied < i.quantity ? `${i.supplied} (מתוך ${i.quantity})` : String(i.quantity);

/** One sticker per order: name, phone, items, order sum, balance line. 3 per row on A4. */
export function Labels({ rows }: { rows: SheetRow[] }) {
  return (
    <div className="labels-grid">
      <style>{`
        .labels-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; }
        .label-cell { border: 1px solid #a8a29e; border-radius: 6px; padding: 3mm; font-size: 12px; line-height: 1.35;
                      break-inside: avoid; background: #fff; min-height: 60mm; }
        @media print { @page { size: A4; margin: 8mm; } .labels-grid { gap: 3mm; } }
        @media (max-width: 640px) { .labels-grid { grid-template-columns: 1fr; } }
      `}</style>
      {rows.map((r) => (
        <div key={r.orderId} className="label-cell">
          <div className="flex justify-between font-bold text-[14px]">
            <span>{r.name}</span>
            <span className="text-stone-500 font-normal">#{r.orderNumber}</span>
          </div>
          {r.phone && <div className="text-stone-600" dir="ltr" style={{ textAlign: "right" }}>{r.phone}</div>}
          <ul className="my-1">
            {r.items.map((i, k) => (
              <li key={k}>
                {i.name} × {qtyText(i)}
              </li>
            ))}
          </ul>
          {r.notes && <div className="text-[11px] italic text-stone-600">{r.notes}</div>}
          <div className="border-t border-stone-300 mt-1 pt-1">
            <div>סכום ההזמנה: {formatPrice(r.orderNet)}</div>
            {r.prevBalance !== 0 && (
              <div>{r.prevBalance > 0 ? `זכות קודמת: ${formatPrice(r.prevBalance)}` : `חוב קודם: ${formatPrice(-r.prevBalance)}`}</div>
            )}
            <div className="font-bold text-[14px]">
              {r.balance.label}: {formatPrice(r.balance.amount)}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Names, amount to pay and a "שולם" tick column, for the host's table. */
export function PickupList({ rows }: { rows: SheetRow[] }) {
  const total = rows.reduce((t, r) => t + (r.balance.label === "לתשלום" ? r.balance.amount : 0), 0);
  return (
    <table className="w-full text-sm bg-white border-collapse">
      <thead>
        <tr className="bg-stone-100">
          <th className="border border-stone-300 p-1.5 text-right w-8">#</th>
          <th className="border border-stone-300 p-1.5 text-right">שם</th>
          <th className="border border-stone-300 p-1.5 text-right">פריטים</th>
          <th className="border border-stone-300 p-1.5 text-right">לתשלום</th>
          <th className="border border-stone-300 p-1.5 text-right w-16">שולם</th>
          <th className="border border-stone-300 p-1.5 text-right w-16">נאסף</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, n) => (
          <tr key={r.orderId} style={{ breakInside: "avoid" }}>
            <td className="border border-stone-300 p-1.5">{n + 1}</td>
            <td className="border border-stone-300 p-1.5 font-medium">{r.name}</td>
            <td className="border border-stone-300 p-1.5 text-xs">{r.items.map((i) => `${i.name} × ${qtyText(i)}`).join(", ")}</td>
            <td className="border border-stone-300 p-1.5 whitespace-nowrap">
              {r.balance.label === "לתשלום" ? formatPrice(r.balance.amount) : `זכות ${formatPrice(r.balance.amount)}`}
            </td>
            <td className="border border-stone-300 p-1.5" />
            <td className="border border-stone-300 p-1.5" />
          </tr>
        ))}
        <tr className="font-bold">
          <td className="border border-stone-300 p-1.5" colSpan={3}>
            סה״כ לגבייה ({rows.length} הזמנות)
          </td>
          <td className="border border-stone-300 p-1.5">{formatPrice(total)}</td>
          <td className="border border-stone-300 p-1.5" colSpan={2} />
        </tr>
      </tbody>
    </table>
  );
}

/**
 * The order summary ("ריכוז הזמנות"): per order its lines, sum, previous
 * balance and what to pay. `withPhones` only for signed-in admin/duty views;
 * the group's secret-link page shows names only.
 */
export function OrderSummary({ rows, withPhones }: { rows: SheetRow[]; withPhones: boolean }) {
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.orderId} className="bg-white rounded-lg border border-stone-200 p-3" style={{ breakInside: "avoid" }}>
          <div className="flex justify-between gap-2 flex-wrap">
            <span className="font-semibold">
              {r.name}
              {withPhones && r.phone ? <span className="text-sm text-stone-500 font-normal"> · {r.phone}</span> : null}
            </span>
            <span className="font-semibold">
              {r.balance.label}: {formatPrice(r.balance.amount)}
            </span>
          </div>
          <div className="text-sm text-stone-700">{r.items.map((i) => `${i.name} × ${qtyText(i)}`).join(" · ")}</div>
          <div className="text-xs text-stone-500">
            סכום ההזמנה {formatPrice(r.orderNet)}
            {r.prevBalance !== 0 && (r.prevBalance > 0 ? ` · זכות קודמת ${formatPrice(r.prevBalance)}` : ` · חוב קודם ${formatPrice(-r.prevBalance)}`)}
            {r.notes ? ` · ${r.notes}` : ""}
          </div>
        </div>
      ))}
    </div>
  );
}
