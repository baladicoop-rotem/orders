import { NextRequest, NextResponse } from "next/server";
import { setSetting } from "@/lib/db";
import { SETTING_KEYS } from "@/lib/settingsSpec";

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
    await setSetting(key, String(value ?? "").trim());
  }
  return NextResponse.json({ ok: true });
}
