// The pickup badge at the top of the shop (and the confirmation on /success):
// a tomato ticket, Baladi's counterpart to Walaja's round stamp.
export default function DeliveryStamp({ top, bottom }: { top: string; bottom: string }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full bg-tomato-600 text-white px-4 py-1.5 shadow-sm">
      <span className="font-bold text-sm">{top}</span>
      <span className="w-px h-4 bg-white/50" />
      <span className="text-sm">{bottom}</span>
    </div>
  );
}
