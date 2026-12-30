// Edit an order in one place (spec 4.2): lines, notes, surcharge waiver.
// Totals, surcharge and the ledger charge follow automatically
// (syncOrderTotals). A locked round's orders can't change.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { adminActor } from "@/lib/auth";
import { adminSetLines, orderRoundStatus, syncOrderTotals, type AdminLine } from "@/lib/orders";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  const r = await orderRoundStatus(id);
  if (!r) return fail("ההזמנה לא נמצאה", 404);
  if (r.status === "locked") return fail("הסבב נעול. תיקונים נעשים בתנועה ידנית בכרטיס הלקוח.");

  if (Array.isArray(b.lines)) {
    const lines = b.lines as AdminLine[];
    if (!lines.some((l) => Number(l.quantity) > 0)) return fail("אין פריטים. כדי לבטל את ההזמנה יש למחוק אותה.");
    const err = await adminSetLines(id, lines);
    if (err) return fail(err);
  }
  if ("notes" in b) await sql`UPDATE orders SET notes = ${String(b.notes || "").trim()} WHERE id = ${id}`;
  if ("surchargeWaived" in b) {
    const waived = Boolean(b.surchargeWaived);
    const reason = String(b.waiveReason || "").trim();
    if (waived && !reason) return fail("יש לכתוב סיבה לוויתור על התוספת");
    await sql`UPDATE orders SET surcharge_waived = ${waived}, surcharge_waive_reason = ${waived ? reason : ""} WHERE id = ${id}`;
  }
  const totals = await syncOrderTotals(id, "admin", await adminActor());
  return NextResponse.json({ ok: true, totals });
}

// Deleting an order removes its charge and shortage credit. Payments and
// discounts recorded against it stay on the customer's account (their
// order_id becomes NULL), since that money was really paid.
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const r = await orderRoundStatus(id);
  if (!r) return fail("ההזמנה לא נמצאה", 404);
  if (r.status === "locked") return fail("הסבב נעול. תיקונים נעשים בתנועה ידנית בכרטיס הלקוח.");
  await sql.transaction([
    sql`DELETE FROM customer_transactions WHERE order_id = ${id} AND type IN ('order_charge', 'shortage_credit')`,
    sql`DELETE FROM orders WHERE id = ${id}`,
  ]);
  return NextResponse.json({ ok: true, roundId: r.roundId });
}
