import { NextRequest, NextResponse } from "next/server";
import { insertRow, pick } from "@/lib/fields";
import { USER_FIELDS } from "./spec";

export const dynamic = "force-dynamic";

// users = admins only (spec 4.9). Duty members aren't users.
export async function POST(req: NextRequest) {
  const values = pick(await req.json().catch(() => ({})), USER_FIELDS);
  if (!values.name || !String(values.email || "").includes("@")) {
    return NextResponse.json({ error: "שם ומייל נדרשים" }, { status: 400 });
  }
  try {
    const id = await insertRow("users", { ...values, is_admin: true });
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    if (String(e).includes("users_email_idx")) return NextResponse.json({ error: "המייל כבר קיים" }, { status: 409 });
    throw e;
  }
}
