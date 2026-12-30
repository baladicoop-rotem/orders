// Wallet at a glance (spec 4.12): what's in it, who holds it, and what the
// next transporter needs. Server component, shared by admin and duty screens.
import { formatDay, formatPickupDate, formatPrice } from "@/lib/format";
import type { WalletHolder } from "@/lib/wallet";
import type { nextTransportOutlook } from "@/lib/wallet";

type Outlook = Awaited<ReturnType<typeof nextTransportOutlook>>;

const tile = "bg-white rounded-xl border border-stone-200 p-3";

export default function WalletSummary({ outlook, holder }: { outlook: Outlook; holder: WalletHolder }) {
  const r = outlook.round;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className={tile}>
          <div className="text-xs text-stone-500">אמור להיות בארנק</div>
          <div className={`text-2xl font-semibold ${outlook.balance < 0 ? "text-red-700" : ""}`}>{formatPrice(outlook.balance)}</div>
        </div>
        <div className={tile}>
          <div className="text-xs text-stone-500">הארנק אצל</div>
          <div className="text-lg font-semibold">{holder ? holder.name : "לא נרשם"}</div>
          {holder && <div className="text-xs text-stone-500">מאז {formatDay(holder.since)}{holder.phone ? ` · ${holder.phone}` : ""}</div>}
        </div>
        {r && (
          <div className={`${tile} col-span-2 sm:col-span-1`}>
            <div className="text-xs text-stone-500">
              תשלום לספק ב{formatPickupDate(r.pickupDate)}
              {r.transporter ? ` · ${r.transporter}` : ""}
            </div>
            <div className="text-lg font-semibold">
              {r.paid > 0 && r.expected - r.paid <= 0 ? `שולם ${formatPrice(r.paid)}` : `צפוי ${formatPrice(r.expected)}`}
            </div>
            <div className="text-xs text-stone-500">
              {r.basis === "previous" ? "הערכה לפי הסבב הקודם (ההזמנות עוד פתוחות)" : "לפי ההזמנות"}
              {r.paid > 0 && r.expected - r.paid > 0 ? ` · כבר שולמו ${formatPrice(r.paid)}` : ""}
            </div>
          </div>
        )}
      </div>
      {r && r.need > 0 && (
        <p className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-sm font-medium">
          צריך להוסיף {formatPrice(r.need)} לארנק לפני האיסוף ב{formatPickupDate(r.pickupDate)}. מי שמוסיף/ה כסף משלו/ה — נרשם כזיכוי בחשבון.
        </p>
      )}
    </div>
  );
}
