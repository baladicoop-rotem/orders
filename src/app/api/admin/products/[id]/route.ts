import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  if (b.name_he !== undefined) await sql`UPDATE products SET name_he = ${String(b.name_he)} WHERE id = ${id}`;
  if (b.name_ar !== undefined) await sql`UPDATE products SET name_ar = ${String(b.name_ar)} WHERE id = ${id}`;
  if (b.price !== undefined) await sql`UPDATE products SET price = ${Number(b.price)} WHERE id = ${id}`;
  if (b.category_id !== undefined)
    await sql`UPDATE products SET category_id = ${b.category_id ? Number(b.category_id) : null} WHERE id = ${id}`;
  if (b.image_url !== undefined)
    await sql`UPDATE products SET image_url = ${b.image_url ? String(b.image_url) : null} WHERE id = ${id}`;
  if (b.max_qty !== undefined) await sql`UPDATE products SET max_qty = ${Number(b.max_qty)} WHERE id = ${id}`;
  if (b.is_available !== undefined) await sql`UPDATE products SET is_available = ${Boolean(b.is_available)} WHERE id = ${id}`;
  if (b.supplier_id !== undefined)
    await sql`UPDATE products SET supplier_id = ${b.supplier_id ? Number(b.supplier_id) : null} WHERE id = ${id}`;
  if (b.sort_order !== undefined) await sql`UPDATE products SET sort_order = ${Number(b.sort_order)} WHERE id = ${id}`;
  if (b.has_packaging_deduction !== undefined)
    await sql`UPDATE products SET has_packaging_deduction = ${Boolean(b.has_packaging_deduction)} WHERE id = ${id}`;
  if (b.short_name_he !== undefined)
    await sql`UPDATE products SET short_name_he = ${String(b.short_name_he)} WHERE id = ${id}`;
  if (b.description !== undefined)
    await sql`UPDATE products SET description = ${String(b.description)} WHERE id = ${id}`;
  if (b.excluded_from_tel_aviv !== undefined) {
    const roundRows = await sql`SELECT id FROM round_types WHERE slug = 'tel_aviv'`;
    if (roundRows.length) {
      const roundId = roundRows[0].id;
      if (b.excluded_from_tel_aviv) {
        await sql`
          INSERT INTO product_round_exclusions (product_id, round_type_id)
          VALUES (${id}, ${roundId})
          ON CONFLICT DO NOTHING`;
      } else {
        await sql`DELETE FROM product_round_exclusions WHERE product_id = ${id} AND round_type_id = ${roundId}`;
      }
    }
  }
  if (b.excluded_from_regular !== undefined) {
    const roundRows = await sql`SELECT id FROM round_types WHERE slug = 'regular'`;
    if (roundRows.length) {
      const roundId = roundRows[0].id;
      if (b.excluded_from_regular) {
        await sql`
          INSERT INTO product_round_exclusions (product_id, round_type_id)
          VALUES (${id}, ${roundId})
          ON CONFLICT DO NOTHING`;
      } else {
        await sql`DELETE FROM product_round_exclusions WHERE product_id = ${id} AND round_type_id = ${roundId}`;
      }
    }
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  await sql`DELETE FROM products WHERE id = ${Number(params.id)}`;
  return NextResponse.json({ ok: true });
}
