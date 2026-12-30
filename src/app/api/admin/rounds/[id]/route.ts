// Edit a round's details and suppliers, or change its status by hand (spec
// 4.1: the manual switch wins over the schedule).
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { adminActor } from "@/lib/auth";
import { refreshRoundStatuses, setRoundSuppliers } from "@/lib/rounds";
import { parseRoundBody } from "../parse";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function hasOpenSupplier(id: number) {
  const r = await sql`SELECT 1 FROM round_suppliers WHERE round_id = ${id} AND closes_at > NOW() LIMIT 1`;
  return r.length > 0;
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  const rows = await sql`SELECT status FROM rounds WHERE id = ${id}`;
  if (!rows.length) return fail("הסבב לא נמצא", 404);
  const status = rows[0].status as string;

  if (b.action) {
    const action = String(b.action);
    if (status === "locked") return fail("הסבב נעול");
    if (action === "open") {
      if (!(await hasOpenSupplier(id))) return fail("מועד הסגירה של כל הספקים כבר עבר. יש לעדכן מועד סגירה קודם.");
      const other = await sql`SELECT pickup_date FROM rounds WHERE status = 'open' AND id <> ${id} LIMIT 1`;
      if (other.length) return fail("סבב אחר פתוח כרגע להזמנות. יש לסגור אותו קודם.");
      await sql`UPDATE rounds SET status = 'open', opens_at = LEAST(COALESCE(opens_at, NOW()), NOW()) WHERE id = ${id}`;
    } else if (action === "close") {
      if (status !== "open") return fail("הסבב אינו פתוח");
      await sql`UPDATE rounds SET status = 'closed' WHERE id = ${id}`;
    } else if (action === "collected") {
      if (status !== "closed" && status !== "open") return fail("אפשר לסמן כנאסף רק סבב שנסגר");
      await sql`UPDATE rounds SET status = 'collected' WHERE id = ${id}`;
    } else if (action === "lock") {
      if (status !== "closed" && status !== "collected") return fail("אפשר לנעול רק סבב שנסגר להזמנות");
      const actor = await adminActor();
      await sql`UPDATE rounds SET status = 'locked', locked_at = NOW(), locked_by = ${actor} WHERE id = ${id}`;
    } else {
      return fail("פעולה לא מוכרת");
    }
    await refreshRoundStatuses();
    return NextResponse.json({ ok: true });
  }

  if (status === "locked") return fail("הסבב נעול ואי אפשר לערוך אותו");
  const parsed = parseRoundBody(b);
  if ("error" in parsed) return fail(parsed.error);
  try {
    await sql`
      UPDATE rounds SET pickup_date = ${parsed.pickupDate}, pickup_hours = ${parsed.pickupHours},
             week_note = ${parsed.weekNote}, whatsapp_group_link = ${parsed.whatsappGroupLink},
             opens_at = (NULLIF(${parsed.opensAt}, '')::timestamp AT TIME ZONE 'Asia/Jerusalem')
      WHERE id = ${id}`;
  } catch (e) {
    if (String(e).includes("rounds_pickup_date_key")) return fail("כבר קיים סבב עם תאריך האיסוף הזה", 409);
    throw e;
  }
  await setRoundSuppliers(id, parsed.suppliers);
  // A draft whose opening time was moved into the past opens now; an open
  // round whose closing time was moved back stays open.
  await refreshRoundStatuses();
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const orders = await sql`SELECT 1 FROM orders WHERE round_id = ${id} LIMIT 1`;
  if (orders.length) return fail("יש הזמנות בסבב הזה, ולכן אי אפשר למחוק אותו");
  const used = await sql`
    SELECT 1 FROM customer_transactions WHERE round_id = ${id}
    UNION ALL SELECT 1 FROM wallet_entries WHERE round_id = ${id}
    UNION ALL SELECT 1 FROM surplus_items WHERE round_id = ${id} LIMIT 1`;
  if (used.length) return fail("לסבב יש תנועות או עודפים, ולכן אי אפשר למחוק אותו");
  await sql`DELETE FROM rounds WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}
