import { NextRequest, NextResponse } from "next/server";
import { getOrderWithPickup, sendConfirmationEmail, sendReminderEmail } from "@/lib/emails";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json().catch(() => ({}));
  const type = body.type as string;
  const order = await getOrderWithPickup(Number(params.id));
  if (!order) return NextResponse.json({ error: "order not found" }, { status: 404 });
  if (!order.email) return NextResponse.json({ error: "להזמנה אין כתובת מייל" }, { status: 400 });

  try {
    if (type === "confirmation") await sendConfirmationEmail(order);
    else if (type === "reminder") await sendReminderEmail(order);
    else return NextResponse.json({ error: "invalid type" }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "שליחת המייל נכשלה — בדקו את הגדרות Gmail" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
