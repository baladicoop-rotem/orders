import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  try {
    if (b.name !== undefined) await sql`UPDATE users SET name = ${String(b.name)} WHERE id = ${id}`;
    if (b.phone !== undefined) await sql`UPDATE users SET phone = ${String(b.phone)} WHERE id = ${id}`;
    if (b.email !== undefined) await sql`UPDATE users SET email = ${String(b.email).trim().toLowerCase()} WHERE id = ${id}`;
    if (b.is_admin !== undefined) await sql`UPDATE users SET is_admin = ${Boolean(b.is_admin)} WHERE id = ${id}`;
    if (b.is_volunteer !== undefined) await sql`UPDATE users SET is_volunteer = ${Boolean(b.is_volunteer)} WHERE id = ${id}`;
    if (b.is_active !== undefined) await sql`UPDATE users SET is_active = ${Boolean(b.is_active)} WHERE id = ${id}`;
  } catch (e) {
    if (e instanceof Error && "code" in e && (e as { code: string }).code === "23505") {
      return NextResponse.json({ error: "כתובת המייל כבר בשימוש" }, { status: 409 });
    }
    throw e;
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  await sql`UPDATE users SET is_active = FALSE WHERE id = ${Number(params.id)}`;
  return NextResponse.json({ ok: true });
}
