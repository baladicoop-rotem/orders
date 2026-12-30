import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getAdmin } from "@/lib/auth";
import { pick, updateRow } from "@/lib/fields";
import { USER_FIELDS } from "../spec";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const values = pick(await req.json().catch(() => ({})), USER_FIELDS);
  if ("email" in values && !String(values.email).includes("@")) {
    return NextResponse.json({ error: "מייל לא תקין" }, { status: 400 });
  }
  if (values.is_active === false) {
    const me = await getAdmin();
    if (me?.userId === id) return NextResponse.json({ error: "אי אפשר להשבית את עצמך" }, { status: 400 });
    const others = await sql`SELECT 1 FROM users WHERE is_active AND is_admin AND id <> ${id} LIMIT 1`;
    if (!others.length) return NextResponse.json({ error: "חייב להישאר לפחות מנהל/ת פעיל/ה אחד/ת" }, { status: 400 });
  }
  try {
    await updateRow("users", id, values);
  } catch (e) {
    if (String(e).includes("users_email_idx")) return NextResponse.json({ error: "המייל כבר קיים" }, { status: 409 });
    throw e;
  }
  return NextResponse.json({ ok: true });
}
