// Extra phones and emails of a customer (found by any of them).
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { normalizeEmail, normalizePhone } from "@/lib/domain";
import { phoneOwner } from "@/lib/customers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  const kind = b.kind === "email" ? "email" : "phone";
  const value = String(b.value || "").trim();
  const key = kind === "phone" ? normalizePhone(value) : normalizeEmail(value);
  if (kind === "phone" && key.length < 9) return NextResponse.json({ error: "טלפון לא תקין" }, { status: 400 });
  if (kind === "email" && !key.includes("@")) return NextResponse.json({ error: "מייל לא תקין" }, { status: 400 });
  if (kind === "phone") {
    const owner = await phoneOwner(value);
    if (owner) {
      return NextResponse.json(
        { error: owner === id ? "המספר כבר רשום ללקוח הזה" : "המספר שייך ללקוח אחר. אפשר לאחד את הלקוחות." },
        { status: 409 },
      );
    }
  }
  await sql`INSERT INTO customer_contacts (customer_id, kind, value, value_key) VALUES (${id}, ${kind}, ${value}, ${key})`;
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const contactId = Number(req.nextUrl.searchParams.get("contactId"));
  await sql`DELETE FROM customer_contacts WHERE id = ${contactId} AND customer_id = ${Number(params.id)}`;
  return NextResponse.json({ ok: true });
}
