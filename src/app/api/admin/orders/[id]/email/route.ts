import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sendOrderConfirmation } from "@/lib/emails";

export const dynamic = "force-dynamic";

// Re-sends the order confirmation (spec 6.1). Baladi has no reminder email:
// pickup reminders go to the week's WhatsApp group.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json().catch(() => ({}));
  if (body.type !== "confirmation") return NextResponse.json({ error: "invalid type" }, { status: 400 });
  const rows = await sql`SELECT email FROM orders WHERE id = ${Number(params.id)}`;
  if (!rows.length) return NextResponse.json({ error: "order not found" }, { status: 404 });
  if (!rows[0].email) return NextResponse.json({ error: "להזמנה אין כתובת מייל" }, { status: 400 });

  try {
    await sendOrderConfirmation(Number(params.id));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "שליחת המייל נכשלה — בדקו את הגדרות Gmail" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
