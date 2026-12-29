import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  if (!b.name) return NextResponse.json({ error: "שם נדרש" }, { status: 400 });
  if (!b.round_type_id) return NextResponse.json({ error: "יש לבחור סבב" }, { status: 400 });
  const rows = await sql`
    INSERT INTO pickup_points (name, neighborhood, contact_name, address, phone, pickup_hours, instructions, round_type_id)
    VALUES (${String(b.name)}, ${String(b.neighborhood || "")}, ${String(b.contact_name || "")},
            ${String(b.address || "")}, ${String(b.phone || "")}, ${String(b.pickup_hours || "")},
            ${String(b.instructions || "")}, ${Number(b.round_type_id)})
    RETURNING id`;
  return NextResponse.json({ ok: true, id: rows[0].id });
}
