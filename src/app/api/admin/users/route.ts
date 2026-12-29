import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  if (!b.name) return NextResponse.json({ error: "שם נדרש" }, { status: 400 });
  if (!b.email) return NextResponse.json({ error: "אימייל נדרש (משמש להתחברות)" }, { status: 400 });
  try {
    const rows = await sql`
      INSERT INTO users (name, phone, email, is_admin, is_volunteer)
      VALUES (${String(b.name)}, ${String(b.phone || "")}, ${String(b.email).trim().toLowerCase()}, ${Boolean(b.is_admin)}, ${Boolean(b.is_volunteer)})
      RETURNING id`;
    return NextResponse.json({ ok: true, id: rows[0].id });
  } catch (e) {
    if (e instanceof Error && "code" in e && (e as { code: string }).code === "23505") {
      return NextResponse.json({ error: "כתובת המייל כבר בשימוש" }, { status: 409 });
    }
    throw e;
  }
}
