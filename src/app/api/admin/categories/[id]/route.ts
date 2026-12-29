import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  if (b.name_he !== undefined) await sql`UPDATE categories SET name_he = ${String(b.name_he)} WHERE id = ${id}`;
  if (b.sort_order !== undefined) await sql`UPDATE categories SET sort_order = ${Number(b.sort_order)} WHERE id = ${id}`;
  if (b.is_active !== undefined) await sql`UPDATE categories SET is_active = ${Boolean(b.is_active)} WHERE id = ${id}`;
  if (b.image_url !== undefined)
    await sql`UPDATE categories SET image_url = ${b.image_url ? String(b.image_url) : null} WHERE id = ${id}`;
  if (b.description !== undefined)
    await sql`UPDATE categories SET description = ${String(b.description)} WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  await sql`UPDATE categories SET is_active = FALSE WHERE id = ${Number(params.id)}`;
  return NextResponse.json({ ok: true });
}
