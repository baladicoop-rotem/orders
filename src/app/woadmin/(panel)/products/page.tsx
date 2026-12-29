import { sql } from "@/lib/db";
import { Category, Product, Supplier } from "@/lib/types";
import { getSessionRole } from "@/lib/auth";
import ProductsManager from "@/components/ProductsManager";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const role = await getSessionRole();
  const categories = (await sql`SELECT * FROM categories ORDER BY sort_order, id`) as Category[];
  const suppliers = (await sql`SELECT * FROM suppliers ORDER BY sort_order, id`) as Supplier[];
  const products = (await sql`SELECT * FROM products ORDER BY sort_order, id`).map((p) => ({
    ...p,
    price: Number(p.price),
  })) as Product[];
  const exclusionRows = await sql`
    SELECT e.product_id, r.slug FROM product_round_exclusions e
    JOIN round_types r ON r.id = e.round_type_id
    WHERE r.slug IN ('tel_aviv', 'regular')`;
  const excludedFromTelAvivIds = exclusionRows.filter((r) => r.slug === "tel_aviv").map((r) => r.product_id as number);
  const excludedFromRegularIds = exclusionRows.filter((r) => r.slug === "regular").map((r) => r.product_id as number);

  return (
    <ProductsManager
      categories={categories}
      suppliers={suppliers}
      products={products}
      isAdmin={!!role?.isAdmin}
      excludedFromTelAvivIds={excludedFromTelAvivIds}
      excludedFromRegularIds={excludedFromRegularIds}
    />
  );
}
