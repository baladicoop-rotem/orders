// Rename a period, or publish it: publishing emails everyone already
// assigned (once per slot) and opens its free slots for sign-up.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sendDutyMessage } from "@/lib/dutyMessages";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  const p = await sql`SELECT status FROM duty_periods WHERE id = ${id}`;
  if (!p.length) return NextResponse.json({ error: "הסידור לא נמצא" }, { status: 404 });
  if (typeof b.name === "string") {
    if (!b.name.trim()) return NextResponse.json({ error: "יש לתת שם" }, { status: 400 });
    await sql`UPDATE duty_periods SET name = ${b.name.trim()} WHERE id = ${id}`;
  }
  let sent = 0;
  if (b.action === "publish") {
    await sql`UPDATE duty_periods SET status = 'published', published_at = COALESCE(published_at, NOW()) WHERE id = ${id}`;
    const slots = await sql`
      SELECT s.id FROM duty_slots s JOIN rounds r ON r.id = s.round_id
      WHERE r.duty_period_id = ${id} AND s.customer_id IS NOT NULL AND s.reminded_publish_at IS NULL`;
    for (const s of slots) {
      try {
        if (await sendDutyMessage(s.id, "publish")) sent++;
      } catch (e) {
        console.error("publish reminder", s.id, e);
      }
    }
  }
  if (b.action === "unpublish") await sql`UPDATE duty_periods SET status = 'draft' WHERE id = ${id}`;
  return NextResponse.json({ ok: true, sent });
}
