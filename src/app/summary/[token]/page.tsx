// The weekly group's read-only order summary (spec 4.8), behind the round's
// secret link: names, lines and what each pays, so members can pick up for
// each other. No phones, no address. Stops working once the round is locked.
import { getRoundSheet, roundByToken, roundHeader } from "@/lib/distribution";
import { formatPickupDate } from "@/lib/format";
import { OrderSummary } from "@/components/distribution/Sheets";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function SummaryPage({ params }: { params: { token: string } }) {
  const roundId = await roundByToken(params.token);
  if (!roundId) {
    return (
      <main className="max-w-md mx-auto p-6 mt-16 text-center">
        <p>הקישור הזה כבר לא פעיל.</p>
      </main>
    );
  }
  const [h, rows] = await Promise.all([roundHeader(roundId), getRoundSheet(roundId)]);
  return (
    <main className="max-w-2xl mx-auto p-3 space-y-3">
      <h1 className="text-xl font-bold">
        בלדי בקטמון · ריכוז הזמנות · {h ? formatPickupDate(h.pickupDate) : ""}
      </h1>
      <p className="text-sm text-stone-600">{rows.length} הזמנות. התשלום במזומן באיסוף.</p>
      <OrderSummary rows={rows} withPhones={false} />
    </main>
  );
}
