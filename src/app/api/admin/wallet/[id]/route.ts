import { NextRequest, NextResponse } from "next/server";
import { deleteWalletEntry } from "@/lib/wallet";

export const dynamic = "force-dynamic";

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const err = await deleteWalletEntry(Number(params.id));
  if (err) return NextResponse.json({ error: err }, { status: 409 });
  return NextResponse.json({ ok: true });
}
