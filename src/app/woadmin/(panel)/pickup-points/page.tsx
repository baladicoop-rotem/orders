import { sql } from "@/lib/db";
import { PickupPoint, RoundType } from "@/lib/types";
import PickupManager from "@/components/PickupManager";

export const dynamic = "force-dynamic";

export default async function PickupPointsPage() {
  const points = (await sql`SELECT * FROM pickup_points ORDER BY id`) as PickupPoint[];
  const roundTypes = (await sql`SELECT * FROM round_types ORDER BY id`) as RoundType[];
  return <PickupManager points={points} roundTypes={roundTypes} />;
}
