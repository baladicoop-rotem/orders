// Manual order (spec 4.2): a phone order, a late order, or a surplus sale.
// One order per customer per round: if one exists, the admin edits it.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { adminActor } from "@/lib/auth";
import { getCustomer } from "@/lib/shop";
import { adminSetLines, syncOrderTotals, type AdminLine } from "@/lib/orders";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400, extra = {}) => NextResponse.json({ error, ...extra }, { status });

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const roundId = Number(b.roundId);
  const customer = await getCustomer(Number(b.customerId));
  const lines: AdminLine[] = Array.isArray(b.lines) ? b.lines : [];
  if (!customer) return fail("יש לבחור לקוח");
  if (!lines.some((l) => Number(l.quantity) > 0)) return fail("אין פריטים בהזמנה");
  const rounds = await sql`SELECT status FROM rounds WHERE id = ${roundId}`;
  if (!rounds.length) return fail("הסבב לא נמצא");
  if (rounds[0].status === "locked") return fail("הסבב נעול");
  const existing = await sql`SELECT id FROM orders WHERE round_id = ${roundId} AND customer_id = ${customer.id}`;
  if (existing.length) {
    return fail("ללקוח כבר יש הזמנה בסבב הזה", 409, { orderId: existing[0].id });
  }

  const actor = await adminActor();
  const rows = await sql`
    INSERT INTO orders (order_number, round_id, customer_id, customer_name, phone, email, notes, duty_participant, last_edited_by)
    VALUES (nextval('order_number_seq'), ${roundId}, ${customer.id}, ${customer.name}, ${customer.phone}, ${customer.email},
            ${String(b.notes || "").trim()}, ${customer.isDutyParticipant}, 'admin')
    RETURNING id`;
  const orderId = rows[0].id as number;
  const err = await adminSetLines(orderId, lines);
  if (err) {
    await sql`DELETE FROM orders WHERE id = ${orderId}`;
    return fail(err);
  }
  await syncOrderTotals(orderId, "admin", actor);
  return NextResponse.json({ ok: true, id: orderId });
}
