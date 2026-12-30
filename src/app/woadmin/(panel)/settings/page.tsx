import { sql } from "@/lib/db";
import { SETTING_KEYS } from "@/lib/settingsSpec";
import SettingsForm from "@/components/admin/SettingsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const rows = await sql`SELECT key, value FROM settings`;
  const initial: Record<string, string> = {};
  for (const r of rows) if (SETTING_KEYS.has(r.key as string)) initial[r.key as string] = r.value as string;
  return <SettingsForm initial={initial} />;
}
