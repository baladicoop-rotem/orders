import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  if (b.ordering_open !== undefined) {
    await sql`UPDATE round_types SET ordering_open = ${Boolean(b.ordering_open)} WHERE id = ${id}`;
  }
  if (b.next_delivery_date !== undefined) {
    await sql`UPDATE round_types SET next_delivery_date = ${b.next_delivery_date || null} WHERE id = ${id}`;
  }
  if (b.closed_message !== undefined) {
    await sql`UPDATE round_types SET closed_message = ${String(b.closed_message)} WHERE id = ${id}`;
  }
  if (b.intro_text !== undefined) {
    await sql`UPDATE round_types SET intro_text = ${String(b.intro_text)} WHERE id = ${id}`;
  }
  if (b.allow_home_delivery !== undefined) {
    await sql`UPDATE round_types SET allow_home_delivery = ${Boolean(b.allow_home_delivery)} WHERE id = ${id}`;
  }
  return NextResponse.json({ ok: true });
}
