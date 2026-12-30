// Ledger entries from the customer card (spec 4.3, 4.4):
//   payment  - cash received outside the pickup day (e.g. handed to an admin)
//   discount - a credit with a reason
//   manual   - a +/- correction, note required. The only way to fix a locked round.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { adminActor } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  const type = String(b.type);
  const amount = Math.round(Number(b.amount) * 100) / 100;
  const note = String(b.note || "").trim();
  if (!["payment", "discount", "manual"].includes(type)) return NextResponse.json({ error: "סוג תנועה לא תקין" }, { status: 400 });
  if (!Number.isFinite(amount) || amount === 0) return NextResponse.json({ error: "סכום לא תקין" }, { status: 400 });
  if (type !== "manual" && amount < 0) return NextResponse.json({ error: "הסכום צריך להיות חיובי" }, { status: 400 });
  if ((type === "manual" || type === "discount") && !note) {
    return NextResponse.json({ error: "יש לכתוב הערה או סיבה" }, { status: 400 });
  }
  const exists = await sql`SELECT 1 FROM customers WHERE id = ${id}`;
  if (!exists.length) return NextResponse.json({ error: "לקוח לא נמצא" }, { status: 404 });
  await sql`
    INSERT INTO customer_transactions (customer_id, type, amount, into_wallet, note, created_by)
    VALUES (${id}, ${type}, ${amount}, ${type === "payment" && Boolean(b.intoWallet)}, ${note}, ${await adminActor()})`;
  return NextResponse.json({ ok: true });
}
