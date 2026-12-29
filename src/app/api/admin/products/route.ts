import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  if (!b.name_he || b.price === undefined) {
    return NextResponse.json({ error: "שם ומחיר נדרשים" }, { status: 400 });
  }
  const rows = await sql`
    INSERT INTO products (name_he, name_ar, price, category_id, image_url, max_qty, is_available, supplier_id, sort_order, has_packaging_deduction, short_name_he, description)
    VALUES (${String(b.name_he)}, ${String(b.name_ar || "")}, ${Number(b.price)},
            ${b.category_id ? Number(b.category_id) : null}, ${b.image_url ? String(b.image_url) : null}, ${Number(b.max_qty) || 3},
            ${b.is_available !== false}, ${b.supplier_id ? Number(b.supplier_id) : null}, ${Number(b.sort_order) || 0},
            ${Boolean(b.has_packaging_deduction)}, ${String(b.short_name_he || b.name_he)}, ${String(b.description || "")})
    RETURNING id`;
  const productId = rows[0].id;

  if (b.excluded_from_tel_aviv) {
    const roundRows = await sql`SELECT id FROM round_types WHERE slug = 'tel_aviv'`;
    if (roundRows.length) {
      await sql`
        INSERT INTO product_round_exclusions (product_id, round_type_id)
        VALUES (${productId}, ${roundRows[0].id})
        ON CONFLICT DO NOTHING`;
    }
  }
  if (b.excluded_from_regular) {
    const roundRows = await sql`SELECT id FROM round_types WHERE slug = 'regular'`;
    if (roundRows.length) {
      await sql`
        INSERT INTO product_round_exclusions (product_id, round_type_id)
        VALUES (${productId}, ${roundRows[0].id})
        ON CONFLICT DO NOTHING`;
    }
  }

  return NextResponse.json({ ok: true, id: productId });
}
