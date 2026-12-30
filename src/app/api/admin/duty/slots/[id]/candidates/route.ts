import { NextRequest, NextResponse } from "next/server";
import { candidates } from "@/lib/roster";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  return NextResponse.json({ candidates: await candidates(Number(params.id)) });
}
