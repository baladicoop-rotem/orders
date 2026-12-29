import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const deliveryDate = String(b.delivery_date || "");
  const pickupPointId = Number(b.pickup_point_id);
  const volunteerId = b.volunteer_id ? Number(b.volunteer_id) : null;

  if (!deliveryDate || !pickupPointId) {
    return NextResponse.json({ error: "חסרים פרטי סבב/נקודת איסוף" }, { status: 400 });
  }

  await sql`
    INSERT INTO pickup_point_assignments (delivery_date, pickup_point_id, volunteer_id)
    VALUES (${deliveryDate}, ${pickupPointId}, ${volunteerId})
    ON CONFLICT (delivery_date, pickup_point_id) DO UPDATE SET volunteer_id = ${volunteerId}`;

  return NextResponse.json({ ok: true });
}
