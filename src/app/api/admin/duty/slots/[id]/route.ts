import { NextRequest, NextResponse } from "next/server";
import { adminActor } from "@/lib/auth";
import { assignSlot } from "@/lib/roster";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const b = await req.json().catch(() => ({}));
  const err = await assignSlot(
    Number(params.id),
    { customerId: b.customerId ?? null, partnerCustomerId: b.partnerCustomerId ?? null, isTentative: Boolean(b.isTentative), note: String(b.note || "") },
    await adminActor(),
  );
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
