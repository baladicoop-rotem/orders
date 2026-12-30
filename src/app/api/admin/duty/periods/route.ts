import { NextRequest, NextResponse } from "next/server";
import { createPeriod } from "@/lib/roster";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const res = await createPeriod(String(b.name || ""), String(b.startsOn || ""), Number(b.weeks));
  if ("error" in res) return NextResponse.json({ error: res.error }, { status: 400 });
  return NextResponse.json({ ok: true, id: res.id });
}
