// Put the round's rounding-up leftovers on the surplus list (spec 4.11).
import { NextRequest, NextResponse } from "next/server";
import { registerPlanSurplus } from "@/lib/purchasing";

export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const changed = await registerPlanSurplus(Number(params.id));
  return NextResponse.json({ ok: true, changed });
}
