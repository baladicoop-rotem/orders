import { NextRequest, NextResponse } from "next/server";
import { sql, recalcOrderTotal } from "@/lib/db";

export const dynamic = "force-dynamic";

// Moves part (or all) of one order_items row's quantity to a different
// supplier for this order only — never touches the product's default
// supplier. Splitting less than the full quantity clones the row (same
// product/price/packaging_deduction snapshot) so every existing
// supplier-grouped report/bookkeeping query picks up the new attribution
// with no changes of its own, since none of them assume one row per product.
export async function POST(req: NextRequest, { params }: { params: { id: string; itemId: string } }) {
  const orderId = Number(params.id);
  const itemId = Number(params.itemId);
  const b = await req.json().catch(() => ({}));
  const quantity = Math.max(1, Number(b.quantity) || 0);
  const supplierId = Number(b.supplierId);

  const items = await sql`SELECT * FROM order_items WHERE id = ${itemId} AND order_id = ${orderId}`;
  if (!items.length) {
    return NextResponse.json({ error: "הפריט לא נמצא" }, { status: 404 });
  }
  const item = items[0];

  if (!supplierId) {
    return NextResponse.json({ error: "יש לבחור ספק" }, { status: 400 });
  }
  if (quantity < 1 || quantity > item.quantity) {
    return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });
  }

  const suppliers = await sql`SELECT id, name FROM suppliers WHERE id = ${supplierId}`;
  if (!suppliers.length) {
    return NextResponse.json({ error: "הספק לא נמצא" }, { status: 404 });
  }
  const supplier = suppliers[0];

  if (supplier.id === item.supplier_id) {
    return NextResponse.json({ error: "הכמות כבר משויכת לספק זה" }, { status: 400 });
  }

  if (quantity === item.quantity) {
    await sql`UPDATE order_items SET supplier = ${supplier.name}, supplier_id = ${supplier.id} WHERE id = ${item.id}`;
  } else {
    await sql`UPDATE order_items SET quantity = ${item.quantity - quantity} WHERE id = ${item.id}`;
    await sql`
      INSERT INTO order_items (order_id, product_id, product_name_he, product_name_ar, supplier, supplier_id, unit_price, packaging_deduction, quantity)
      VALUES (${orderId}, ${item.product_id}, ${item.product_name_he}, ${item.product_name_ar}, ${supplier.name}, ${supplier.id}, ${item.unit_price}, ${item.packaging_deduction}, ${quantity})`;
  }

  await recalcOrderTotal(orderId);

  return NextResponse.json({ ok: true });
}
