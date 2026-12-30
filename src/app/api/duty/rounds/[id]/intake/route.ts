// The host's cash intake (spec 4.9): same as the admin screen, scoped to
// the host's own round and week.
import { NextRequest, NextResponse } from "next/server";
import { getDutyAccess } from "@/lib/duty";
import { saveIntake } from "@/lib/accounts";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const roundId = Number(params.id);
  const access = await getDutyAccess(roundId, "host");
  if (!access) return NextResponse.json({ error: "אין הרשאה לסבב הזה" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const err = await saveIntake(roundId, Array.isArray(b.entries) ? b.entries : [], access.actor);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
