import { sql } from "@/lib/db";
import { getSurchargeRule, getSurplus } from "@/lib/shop";

/** What the order editor can add: every product (available first) and live surplus. */
export async function editorCatalog(orderId: number) {
  const [products, surplus, rule] = await Promise.all([
    sql`SELECT id, name_he, price, is_available FROM products ORDER BY is_available DESC, sort_order, id`,
    getSurplus(orderId),
    getSurchargeRule(),
  ]);
  return {
    products: products.map((p) => ({
      id: p.id as number,
      name: p.name_he as string,
      price: Number(p.price),
      isAvailable: Boolean(p.is_available),
    })),
    surplus: surplus.map((s) => ({ id: s.id, name: s.name, price: s.price, remaining: s.remaining })),
    rule,
  };
}
