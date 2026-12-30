import { NextRequest, NextResponse } from "next/server";
import { setSetting } from "@/lib/db";
import { SETTING_KEYS } from "@/lib/settingsSpec";
import { TEMPLATE_DEFAULTS } from "@/lib/messageTemplates";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  for (const [key, value] of Object.entries(body)) {
    if (!SETTING_KEYS.has(key)) continue;
    if (key === "email_contacts") {
      try {
        if (!Array.isArray(JSON.parse(String(value)))) throw new Error();
      } catch {
        return NextResponse.json({ error: "רשימת אנשי הקשר אינה תקינה" }, { status: 400 });
      }
    }
    let v = String(value ?? "").trim();
    // Unchanged default wording is stored as empty, so later default updates apply.
    if (key in TEMPLATE_DEFAULTS && v.replace(/\r\n/g, "\n") === TEMPLATE_DEFAULTS[key]) v = "";
    await setSetting(key, v);
  }
  return NextResponse.json({ ok: true });
}
