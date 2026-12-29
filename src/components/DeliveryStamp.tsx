export default function DeliveryStamp({ top, bottom }: { top: string; bottom: string }) {
  return (
    <div
      className="stamp-settle rotate-[-4deg] inline-flex flex-col items-center justify-center
        w-28 h-28 rounded-full border-2 border-olive-700 p-1.5 mx-auto"
    >
      <div className="w-full h-full rounded-full border border-olive-700 flex flex-col items-center justify-center gap-0.5 text-olive-800">
        <span className="font-display text-sm leading-tight">{top}</span>
        <span className="text-[11px] leading-tight">{bottom}</span>
      </div>
    </div>
  );
}
