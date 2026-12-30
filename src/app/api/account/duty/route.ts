// "התורנויות שלי" actions for the signed-in customer: sign up for a free
// slot, release their own slot (until duty_release_days before), confirm.
import { NextRequest, NextResponse } from "next/server";
import { getAccountCustomerId } from "@/lib/account";
import { confirmSlot, release, signUp } from "@/lib/roster";
import { sendReleaseAlert } from "@/lib/dutyMessages";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const customerId = getAccountCustomerId();
  if (!customerId) return NextResponse.json({ error: "יש להיכנס לחשבון" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const slotId = Number(b.slotId);
  if (b.action === "signup") {
    const err = await signUp(slotId, customerId);
    if (err) return NextResponse.json({ error: err }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "release") {
    const res = await release(slotId, customerId);
    if ("error" in res) return NextResponse.json({ error: res.error }, { status: 409 });
    await sendReleaseAlert(customerId, res.kind, res.pickupDate);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "confirm") {
    if (!(await confirmSlot(slotId, customerId))) return NextResponse.json({ error: "המשבצת לא שלך" }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "פעולה לא מוכרת" }, { status: 400 });
}
