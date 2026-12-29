import { NextRequest, NextResponse } from "next/server";
import { sql, recalcOrderTotal } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const orderId = Number(params.id);
  const b = await req.json().catch(() => ({}));
  const productId = Number(b.productId);
  const quantity = Math.max(1, Number(b.quantity) || 1);

  if (!productId) {
    return NextResponse.json({ error: "יש לבחור מוצר" }, { status: 400 });
  }

  const products = await sql`
    SELECT p.id, p.name_he, p.name_ar, p.price, COALESCE(s.name, '') AS supplier, s.id AS supplier_id
    FROM products p LEFT JOIN suppliers s ON p.supplier_id = s.id
    WHERE p.id = ${productId}`;
  if (!products.length) {
    return NextResponse.json({ error: "המוצר לא נמצא" }, { status: 404 });
  }
  const p = products[0];

  await sql`
    INSERT INTO order_items (order_id, product_id, product_name_he, product_name_ar, supplier, supplier_id, unit_price, quantity)
    VALUES (${orderId}, ${p.id}, ${p.name_he}, ${p.name_ar}, ${p.supplier}, ${p.supplier_id}, ${p.price}, ${quantity})`;

  await recalcOrderTotal(orderId);

  return NextResponse.json({ ok: true });
}
