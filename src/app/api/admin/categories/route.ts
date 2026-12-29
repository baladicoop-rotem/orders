import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  if (!b.name_he) return NextResponse.json({ error: "שם נדרש" }, { status: 400 });
  const rows = await sql`
    INSERT INTO categories (name_he, sort_order, image_url, description)
    VALUES (${String(b.name_he)}, ${Number(b.sort_order) || 0}, ${b.image_url ? String(b.image_url) : null}, ${String(b.description || "")})
    RETURNING id`;
  return NextResponse.json({ ok: true, id: rows[0].id });
}
