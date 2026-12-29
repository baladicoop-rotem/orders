import Link from "next/link";
import { getSetting } from "@/lib/db";
import { getCatalog, getOpenRound } from "@/lib/shop";
import { getAccountCustomerId } from "@/lib/account";
import { getOrderFor } from "@/lib/orders";
import Shop from "@/components/Shop";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const round = await getOpenRound();

  if (!round || !round.isOrderable) {
    const closedMessage = (await getSetting("closed_message")) || "ההזמנות סגורות כרגע.";
    return (
      <main className="max-w-2xl mx-auto p-6 mt-16 text-center">
        <h1 className="font-display text-3xl font-medium mb-6">בלדי בקטמון — הזמנות הקואופ</h1>
        <div className="bg-wheat-200 border border-wheat-600 rounded-xl p-8 text-lg leading-relaxed whitespace-pre-line">
          {closedMessage}
        </div>
        <Link href="/account" className="inline-block mt-6 text-olive-700 underline">
          החשבון שלי
        </Link>
      </main>
    );
  }

  // A signed-in customer editing their order may keep surplus they already bought.
  const customerId = getAccountCustomerId();
  const order = customerId ? await getOrderFor(round.id, customerId) : null;
  const { categories, products, surplus } = await getCatalog(round, order?.id ?? 0);

  return <Shop round={round} categories={categories} products={products} surplus={surplus} />;
}
