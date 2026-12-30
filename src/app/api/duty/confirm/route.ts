// The confirm button behind the Saturday-night email's link: the signed
// token stands in for signing in. A POST (from the page's button), so mail
// scanners that prefetch links don't confirm on someone's behalf.
import { NextRequest, NextResponse } from "next/server";
import { checkConfirmToken, confirmSlot } from "@/lib/roster";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const f = await req.formData();
  const s = Number(f.get("s"));
  const c = Number(f.get("c"));
  const t = String(f.get("t") || "");
  const ok = checkConfirmToken(s, c, t) && (await confirmSlot(s, c));
  return NextResponse.redirect(new URL(`/duty/confirm?done=${ok ? 1 : 0}`, req.url), 303);
}
