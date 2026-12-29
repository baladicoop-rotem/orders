import { sql } from "@/lib/db";
import { PickupPoint, RoundType } from "@/lib/types";
import CheckoutForm from "@/components/CheckoutForm";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const rows = (await sql`SELECT * FROM round_types WHERE slug = 'regular'`) as RoundType[];
  const roundType = rows[0];

  if (!roundType || !roundType.ordering_open) {
    return (
      <main className="max-w-2xl mx-auto p-6 mt-16 text-center">
        <p className="text-lg">ההזמנות סגורות כרגע.</p>
        <Link href="/" className="text-olive-700 underline">חזרה לדף הראשי</Link>
      </main>
    );
  }

  const pickupPoints = (await sql`
    SELECT * FROM pickup_points WHERE is_active = TRUE AND round_type_id = ${roundType.id} ORDER BY id
  `) as PickupPoint[];

  if (!pickupPoints.length && !roundType.allow_home_delivery) {
    return (
      <main className="max-w-2xl mx-auto p-6 mt-16 text-center">
        <p className="text-lg">אין כרגע נקודות איסוף זמינות. אנא צרו איתנו קשר.</p>
        <Link href="/" className="text-olive-700 underline">חזרה לדף הראשי</Link>
      </main>
    );
  }

  return (
    <main className="max-w-2xl mx-auto p-4">
      <h1 className="font-display text-2xl font-medium my-6 text-center">סיום הזמנה</h1>
      <CheckoutForm roundType={roundType} pickupPoints={pickupPoints} />
    </main>
  );
}
