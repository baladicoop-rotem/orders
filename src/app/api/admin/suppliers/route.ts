import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  if (!b.name) return NextResponse.json({ error: "שם נדרש" }, { status: 400 });
  const rows = await sql`
    INSERT INTO suppliers (name, name_ar, phone, sort_order)
    VALUES (${String(b.name)}, ${String(b.name_ar || "")}, ${String(b.phone || "")}, ${Number(b.sort_order) || 0})
    RETURNING id`;
  return NextResponse.json({ ok: true, id: rows[0].id });
}
