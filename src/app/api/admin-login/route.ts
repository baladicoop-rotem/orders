// Step 1 of the admin email-code sign-in: emails a code to an active admin.
// Step 2 is NextAuth's "email-code" credentials provider (authOptions.ts).
// Always answers the same way, so it can't be used to probe which emails
// are admins.
import { NextRequest, NextResponse } from "next/server";
import { findAdminByEmail } from "@/lib/authOptions";
import { sendCode } from "@/lib/verification";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || "").trim();
  if (!email.includes("@")) return NextResponse.json({ error: "כתובת מייל לא תקינה" }, { status: 400 });
  const row = await findAdminByEmail(email);
  if (row) {
    const sent = await sendCode("admin_login", row.email.trim().toLowerCase());
    if (!sent.ok && sent.status === 429) return NextResponse.json({ error: sent.error }, { status: 429 });
  }
  return NextResponse.json({ ok: true });
}
