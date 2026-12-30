// One printable sheet (labels, pickup list or order summary) with its title.
import { notFound } from "next/navigation";
import { getRoundSheet, roundHeader } from "@/lib/distribution";
import { formatPickupDate } from "@/lib/format";
import PrintButton from "@/components/PrintButton";
import { Labels, OrderSummary, PickupList } from "./Sheets";

export const SHEET_KINDS = { labels: "מדבקות", pickup: "רשימת איסוף", summary: "ריכוז הזמנות" } as const;
export type SheetKind = keyof typeof SHEET_KINDS;

export default async function SheetView({ roundId, kind, back }: { roundId: number; kind: string; back: React.ReactNode }) {
  if (!(kind in SHEET_KINDS)) notFound();
  const k = kind as SheetKind;
  const [h, rows] = await Promise.all([roundHeader(roundId), getRoundSheet(roundId)]);
  if (!h) notFound();
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h1 className="text-xl font-bold">
          {SHEET_KINDS[k]} · {formatPickupDate(h.pickupDate)}
          {h.suppliers ? ` · ${h.suppliers}` : ""}
        </h1>
        <div className="flex gap-2 items-center no-print">
          <PrintButton />
          {back}
        </div>
      </div>
      {!rows.length ? (
        <p className="text-stone-500">אין הזמנות בסבב הזה.</p>
      ) : k === "labels" ? (
        <Labels rows={rows} />
      ) : k === "pickup" ? (
        <PickupList rows={rows} />
      ) : (
        <OrderSummary rows={rows} withPhones />
      )}
    </div>
  );
}
