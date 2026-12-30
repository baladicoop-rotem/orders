import { NextRequest, NextResponse } from "next/server";
import { mergeCustomers } from "@/lib/customers";

export const dynamic = "force-dynamic";

// Merge the customer `fromId` (the duplicate) into this one.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const b = await req.json().catch(() => ({}));
  const err = await mergeCustomers(Number(params.id), Number(b.fromId));
  if (err) return NextResponse.json({ error: err }, { status: 409 });
  return NextResponse.json({ ok: true });
}
