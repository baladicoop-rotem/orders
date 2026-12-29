import { sql } from "@/lib/db";
import { Category, Product, RoundType, dateKey } from "@/lib/types";
import Shop from "@/components/Shop";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const rows = (await sql`SELECT * FROM round_types WHERE slug = 'regular'`) as RoundType[];
  const roundType = rows[0];

  if (!roundType || !roundType.ordering_open) {
    return (
      <main className="max-w-2xl mx-auto p-6 mt-16 text-center">
        <h1 className="font-display text-3xl font-medium mb-6">בלדי בקטמון — הזמנות הקואופ</h1>
        <div className="bg-wheat-200 border border-wheat-600 rounded-xl p-8 text-lg leading-relaxed">
          {roundType?.closed_message || "ההזמנות סגורות כרגע."}
        </div>
      </main>
    );
  }

  const categories = (await sql`
    SELECT * FROM categories WHERE is_active = TRUE ORDER BY sort_order, id
  `) as Category[];
  const products = (await sql`
    SELECT p.* FROM products p
    WHERE p.is_available = TRUE
    AND NOT EXISTS (
      SELECT 1 FROM product_round_exclusions e WHERE e.product_id = p.id AND e.round_type_id = ${roundType.id}
    )
    ORDER BY p.sort_order, p.id
  `).map((p) => ({ ...p, price: Number(p.price) })) as Product[];

  return (
    <Shop
      roundType={roundType}
      categories={categories}
      products={products}
      introText={roundType.intro_text}
      deliveryDate={roundType.next_delivery_date ? dateKey(roundType.next_delivery_date) : ""}
    />
  );
}
