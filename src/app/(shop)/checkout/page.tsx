import Link from "next/link";
import { getOpenRound } from "@/lib/shop";
import CheckoutForm from "@/components/CheckoutForm";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const round = await getOpenRound();

  if (!round || !round.isOrderable) {
    return (
      <main className="max-w-2xl mx-auto p-6 mt-16 text-center">
        <p className="text-lg">ההזמנות סגורות כרגע.</p>
        <Link href="/" className="text-basil-700 underline">
          חזרה לדף הראשי
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-2xl mx-auto p-4">
      <h1 className="font-display text-2xl font-medium my-6 text-center">סיום הזמנה</h1>
      <CheckoutForm pickupDate={round.pickupDate} pickupHours={round.pickupHours} />
    </main>
  );
}
