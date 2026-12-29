import { NextRequest, NextResponse } from "next/server";
import { setSetting } from "@/lib/db";

export const dynamic = "force-dynamic";

const ALLOWED = ["pickup_start_time", "delivery_time_range", "admin_email", "packaging_deduction_amount"];

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  for (const key of ALLOWED) {
    if (b[key] !== undefined) await setSetting(key, String(b[key]));
  }
  return NextResponse.json({ ok: true });
}
