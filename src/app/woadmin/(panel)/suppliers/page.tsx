import { sql } from "@/lib/db";
import SuppliersManager, { type PurchaseItemRow, type SupplierRow } from "@/components/admin/SuppliersManager";

export const dynamic = "force-dynamic";

export default async function SuppliersPage() {
  const [suppliers, items] = await Promise.all([
    sql`SELECT id, name, alt_name, phone, notes, is_weekly, default_close_dow,
               COALESCE(to_char(default_close_time, 'HH24:MI'), '') AS default_close_time, sort_order, is_active
        FROM suppliers ORDER BY is_active DESC, sort_order, id`,
    sql`SELECT pi.*, (SELECT COUNT(*)::int FROM products p WHERE p.purchase_item_id = pi.id) AS product_count
        FROM purchase_items pi ORDER BY pi.is_active DESC, pi.sort_order, pi.id`,
  ]);
  return (
    <SuppliersManager
      suppliers={suppliers as SupplierRow[]}
      purchaseItems={items.map((i) => ({ ...i, supplier_price: Number(i.supplier_price) })) as PurchaseItemRow[]}
    />
  );
}
