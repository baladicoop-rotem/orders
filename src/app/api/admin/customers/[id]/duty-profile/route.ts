// The customer's duty profile ("רשימת התורנים"): feeds the assignment helper.
// An empty body with remove: true deletes it.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

const ROLES = ["transport", "host", "backup_transport", "special_transport", "one_time_host"];
const STATUSES = ["active", "out", "occasional"];

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  if (b.remove) {
    await sql`DELETE FROM duty_profiles WHERE customer_id = ${id}`;
    return NextResponse.json({ ok: true });
  }
  const roles = (Array.isArray(b.roles) ? b.roles : []).filter((r: string) => ROLES.includes(r));
  const supplierIds = (Array.isArray(b.supplierIds) ? b.supplierIds : []).map(Number).filter(Number.isInteger);
  const status = STATUSES.includes(b.rosterStatus) ? b.rosterStatus : "active";
  await sql`
    INSERT INTO duty_profiles (customer_id, roles, supplier_ids, availability_notes, desired_frequency, roster_status, distribution_address)
    VALUES (${id}, ${roles}, ${supplierIds}, ${String(b.availabilityNotes || "")}, ${String(b.desiredFrequency || "")}, ${status},
            ${String(b.distributionAddress || "")})
    ON CONFLICT (customer_id) DO UPDATE SET roles = EXCLUDED.roles, supplier_ids = EXCLUDED.supplier_ids,
      availability_notes = EXCLUDED.availability_notes, desired_frequency = EXCLUDED.desired_frequency,
      roster_status = EXCLUDED.roster_status, distribution_address = EXCLUDED.distribution_address`;
  return NextResponse.json({ ok: true });
}
