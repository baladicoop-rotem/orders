import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sendOrderConfirmation } from "@/lib/emails";

export const dynamic = "force-dynamic";

// Re-sends the order confirmation (spec 4.2, 6.1).
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const rows = await sql`SELECT email FROM orders WHERE id = ${id}`;
  if (!rows.length) return NextResponse.json({ error: "ההזמנה לא נמצאה" }, { status: 404 });
  if (!rows[0].email) return NextResponse.json({ error: "להזמנה אין כתובת מייל" }, { status: 400 });
  try {
    await sendOrderConfirmation(id, { updated: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "שליחת המייל נכשלה — בדקו את הגדרות Gmail" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
