import { NextRequest, NextResponse } from "next/server";
import { createRound, type RoundDraft } from "@/lib/rounds";
import { parseRoundBody } from "./parse";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const parsed = parseRoundBody(await req.json().catch(() => ({})));
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const id = await createRound(parsed as RoundDraft);
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    if (String(e).includes("rounds_pickup_date_key")) {
      return NextResponse.json({ error: "כבר קיים סבב עם תאריך האיסוף הזה" }, { status: 409 });
    }
    throw e;
  }
}
