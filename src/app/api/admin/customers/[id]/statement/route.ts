// Account statement by email (spec 4.3). The WhatsApp version is a wa.me
// link built on the card itself.
import { NextRequest, NextResponse } from "next/server";
import { sendStatementEmail } from "@/lib/emails";

export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const sent = await sendStatementEmail(Number(params.id));
    if (!sent) return NextResponse.json({ error: "ללקוח אין כתובת מייל" }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "שליחת המייל נכשלה" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
