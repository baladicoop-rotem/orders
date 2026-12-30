import { sql } from "@/lib/db";
import ProductsManager, { type ProductRow } from "@/components/admin/ProductsManager";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const [products, categories, suppliers, items] = await Promise.all([
    sql`SELECT * FROM products ORDER BY sort_order, id`,
    sql`SELECT id, name_he AS name FROM categories WHERE is_active = TRUE ORDER BY sort_order, id`,
    sql`SELECT id, name, is_weekly FROM suppliers WHERE is_active = TRUE ORDER BY sort_order, id`,
    sql`SELECT id, name, supplier_id, supplier_price, whole_units_only FROM purchase_items
        WHERE is_active = TRUE ORDER BY sort_order, id`,
  ]);
  return (
    <ProductsManager
      products={
        products.map((p) => ({
          ...p,
          price: Number(p.price),
          per_purchase_unit: Number(p.per_purchase_unit),
        })) as ProductRow[]
      }
      categories={categories as { id: number; name: string }[]}
      suppliers={suppliers.map((s) => ({ id: s.id as number, name: s.name as string }))}
      weeklySupplierIds={suppliers.filter((s) => s.is_weekly).map((s) => s.id as number)}
      purchaseItems={items.map((i) => ({
        id: i.id as number,
        name: i.name as string,
        supplier_id: i.supplier_id as number,
        supplier_price: Number(i.supplier_price),
        whole_units_only: Boolean(i.whole_units_only),
      }))}
    />
  );
}
