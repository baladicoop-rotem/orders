import { sql } from "@/lib/db";
import { SETTING_KEYS } from "@/lib/settingsSpec";
import { TEMPLATE_DEFAULTS } from "@/lib/messageTemplates";
import SettingsForm from "@/components/admin/SettingsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const rows = await sql`SELECT key, value FROM settings`;
  const initial: Record<string, string> = {};
  for (const r of rows) if (SETTING_KEYS.has(r.key as string)) initial[r.key as string] = r.value as string;
  for (const [k, v] of Object.entries(TEMPLATE_DEFAULTS)) if (!initial[k]) initial[k] = v;
  return <SettingsForm initial={initial} />;
}
