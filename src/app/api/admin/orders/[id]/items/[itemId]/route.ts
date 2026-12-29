import { NextRequest, NextResponse } from "next/server";
import { sql, recalcOrderTotal } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string; itemId: string } }) {
  const orderId = Number(params.id);
  const itemId = Number(params.itemId);
  const b = await req.json().catch(() => ({}));

  if (b.quantity !== undefined) {
    const quantity = Math.max(1, Number(b.quantity) || 1);
    await sql`UPDATE order_items SET quantity = ${quantity} WHERE id = ${itemId} AND order_id = ${orderId}`;
    await recalcOrderTotal(orderId);
  }

  // Per-unit add/subtract on this one line's price. unit_price is the single
  // figure both the order total and every supplier-owed query read from
  // (quantity * unit_price), so adjusting it here changes both at once.
  if (b.priceAdjustment !== undefined) {
    const delta = Number(b.priceAdjustment);
    if (!Number.isFinite(delta) || delta === 0) {
      return NextResponse.json({ error: "סכום לא תקין" }, { status: 400 });
    }
    await sql`UPDATE order_items SET unit_price = GREATEST(0, unit_price + ${delta})
              WHERE id = ${itemId} AND order_id = ${orderId}`;
    await recalcOrderTotal(orderId);
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string; itemId: string } }) {
  const orderId = Number(params.id);
  const itemId = Number(params.itemId);
  await sql`DELETE FROM order_items WHERE id = ${itemId} AND order_id = ${orderId}`;
  await recalcOrderTotal(orderId);
  return NextResponse.json({ ok: true });
}
