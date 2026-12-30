import { NextRequest, NextResponse } from "next/server";
import { adminActor } from "@/lib/auth";
import { saveShortages } from "@/lib/accounts";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const b = await req.json().catch(() => ({}));
  const err = await saveShortages(Number(params.id), Array.isArray(b.entries) ? b.entries : [], await adminActor());
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
