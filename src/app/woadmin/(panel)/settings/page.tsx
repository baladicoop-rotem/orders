import { sql } from "@/lib/db";
import { RoundType } from "@/lib/types";
import SettingsForm from "@/components/SettingsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const rows = await sql`SELECT key, value FROM settings`;
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key as string] = r.value as string;
  const roundTypes = (await sql`SELECT * FROM round_types ORDER BY id`) as RoundType[];
  return <SettingsForm settings={settings} roundTypes={roundTypes} />;
}
