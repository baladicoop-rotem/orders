// The signed-in customer's order for the open round.
// GET: its lines in cart form, so "עריכת ההזמנה" can load them into the cart.
//   Lines whose supplier already closed come back locked.
// DELETE: cancel it (only before any of it is locked, see cancelOrder()).
import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getAccountCustomerId } from "@/lib/account";
import { getOpenRound } from "@/lib/shop";
import { cancelOrder, getExistingLines, getOrderFor } from "@/lib/orders";

export const dynamic = "force-dynamic";

async function context() {
  const customerId = getAccountCustomerId();
  if (!customerId) return { error: NextResponse.json({ error: "יש להיכנס לחשבון" }, { status: 401 }) };
  const round = await getOpenRound();
  if (!round || !round.isOrderable) {
    return { error: NextResponse.json({ error: "ההזמנות לסבב הזה כבר נסגרו" }, { status: 403 }) };
  }
  const order = await getOrderFor(round.id, customerId);
  if (!order) return { error: NextResponse.json({ error: "אין הזמנה בסבב הפתוח" }, { status: 404 }) };
  return { round, order };
}

export async function GET() {
  const ctx = await context();
  if ("error" in ctx) return ctx.error;
  const [lines, notes] = await Promise.all([
    getExistingLines(ctx.round, ctx.order.id),
    sql`SELECT notes FROM orders WHERE id = ${ctx.order.id}`,
  ]);
  return NextResponse.json({
    orderNumber: ctx.order.orderNumber,
    notes: (notes[0]?.notes as string) || "",
    items: lines.map((l) => ({
      key: l.key,
      productId: l.productId,
      surplusItemId: l.surplusItemId,
      name: l.name,
      price: l.unitPrice,
      qty: l.quantity,
      locked: l.frozen,
    })),
  });
}

export async function DELETE() {
  const ctx = await context();
  if ("error" in ctx) return ctx.error;
  const err = await cancelOrder(ctx.round, ctx.order);
  if (err) return NextResponse.json({ error: err }, { status: 409 });
  return NextResponse.json({ ok: true });
}
