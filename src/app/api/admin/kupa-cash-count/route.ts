import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const deliveryDate = String(b.delivery_date || "");
  const amount = Number(b.amount) || 0;
  if (!deliveryDate) return NextResponse.json({ error: "חסר תאריך סבב" }, { status: 400 });

  // Self-healing create: this table was added after initial deploy, so a
  // plain INSERT would 500 on a DB that hasn't had schema.sql re-applied —
  // same reasoning as the identical statement in bookkeeping/page.tsx.
  await sql`
    CREATE TABLE IF NOT EXISTS kupa_cash_counts (
      delivery_date DATE PRIMARY KEY,
      amount NUMERIC(10,2) NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  await sql`
    INSERT INTO kupa_cash_counts (delivery_date, amount, updated_at)
    VALUES (${deliveryDate}, ${amount}, NOW())
    ON CONFLICT (delivery_date) DO UPDATE SET amount = ${amount}, updated_at = NOW()`;

  return NextResponse.json({ ok: true });
}
