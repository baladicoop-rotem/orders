import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { pick, updateRow } from "@/lib/fields";
import { PRODUCT_FIELDS, productError } from "../spec";

export const dynamic = "force-dynamic";

// A price change applies to new orders only: order lines keep their own
// snapshot of the price (spec 4.6).
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const values = pick(await req.json().catch(() => ({})), PRODUCT_FIELDS);
  const err = productError(values, false);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  await updateRow("products", Number(params.id), values);
  return NextResponse.json({ ok: true });
}

// Order lines keep their snapshot (product_id becomes NULL), but surplus
// rows need the product, so a product with surplus can't be deleted.
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const surplus = await sql`SELECT 1 FROM surplus_items WHERE product_id = ${id} LIMIT 1`;
  if (surplus.length) return NextResponse.json({ error: "למוצר יש עודפים. אפשר לסמן אותו כלא זמין." }, { status: 409 });
  await sql`DELETE FROM products WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}
