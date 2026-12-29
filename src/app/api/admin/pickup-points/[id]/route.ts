import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

const FIELDS = ["name", "neighborhood", "contact_name", "address", "phone", "pickup_hours", "instructions"] as const;

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  for (const f of FIELDS) {
    if (b[f] !== undefined) {
      await sql.query(`UPDATE pickup_points SET ${f} = $1 WHERE id = $2`, [String(b[f]), id]);
    }
  }
  if (b.is_active !== undefined) {
    await sql`UPDATE pickup_points SET is_active = ${Boolean(b.is_active)} WHERE id = ${id}`;
  }
  if (b.round_type_id !== undefined) {
    await sql`UPDATE pickup_points SET round_type_id = ${Number(b.round_type_id)} WHERE id = ${id}`;
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  await sql`UPDATE pickup_points SET is_active = FALSE WHERE id = ${Number(params.id)}`;
  return NextResponse.json({ ok: true });
}
