// A duty message for one slot: GET its WhatsApp text, POST to email it now.
import { NextRequest, NextResponse } from "next/server";
import { dutyMessageText, sendDutyMessage, type DutyMessageKind } from "@/lib/dutyMessages";

export const dynamic = "force-dynamic";

const KINDS: DutyMessageKind[] = ["publish", "early", "confirm", "details"];

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const kind = req.nextUrl.searchParams.get("kind") as DutyMessageKind;
  if (!KINDS.includes(kind)) return NextResponse.json({ error: "סוג הודעה לא מוכר" }, { status: 400 });
  const text = await dutyMessageText(Number(params.id), kind);
  if (text == null) return NextResponse.json({ error: "אין תורן/ית במשבצת" }, { status: 404 });
  return NextResponse.json({ text });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const b = await req.json().catch(() => ({}));
  if (!KINDS.includes(b.kind)) return NextResponse.json({ error: "סוג הודעה לא מוכר" }, { status: 400 });
  try {
    const sent = await sendDutyMessage(Number(params.id), b.kind);
    if (!sent) return NextResponse.json({ error: "אין כתובת מייל לתורן/ית" }, { status: 400 });
  } catch (e) {
    console.error("duty message", e);
    return NextResponse.json({ error: "שליחת המייל נכשלה" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
