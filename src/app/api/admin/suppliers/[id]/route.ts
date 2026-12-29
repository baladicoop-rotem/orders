import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  if (b.name !== undefined) await sql`UPDATE suppliers SET name = ${String(b.name)} WHERE id = ${id}`;
  if (b.name_ar !== undefined) await sql`UPDATE suppliers SET name_ar = ${String(b.name_ar)} WHERE id = ${id}`;
  if (b.phone !== undefined) await sql`UPDATE suppliers SET phone = ${String(b.phone)} WHERE id = ${id}`;
  if (b.sort_order !== undefined) await sql`UPDATE suppliers SET sort_order = ${Number(b.sort_order)} WHERE id = ${id}`;
  if (b.is_active !== undefined) await sql`UPDATE suppliers SET is_active = ${Boolean(b.is_active)} WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  await sql`UPDATE suppliers SET is_active = FALSE WHERE id = ${Number(params.id)}`;
  return NextResponse.json({ ok: true });
}
