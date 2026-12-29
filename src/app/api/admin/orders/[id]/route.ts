import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const body = await req.json().catch(() => ({}));

  if (body.volunteerId !== undefined) {
    await sql`UPDATE orders SET volunteer_id = ${body.volunteerId ? Number(body.volunteerId) : null} WHERE id = ${id}`;
  }
  if (body.notes !== undefined) {
    await sql`UPDATE orders SET notes = ${String(body.notes)} WHERE id = ${id}`;
  }
  if (body.isHomeDelivery !== undefined) {
    const order = await sql`SELECT round_type_id FROM orders WHERE id = ${id}`;
    if (!order.length) return NextResponse.json({ error: "הזמנה לא נמצאה" }, { status: 404 });
    const roundTypeId = order[0].round_type_id;

    if (body.isHomeDelivery) {
      const address = String(body.deliveryAddress || "").trim();
      if (!address) return NextResponse.json({ error: "כתובת נדרשת למשלוח" }, { status: 400 });
      const rt = await sql`SELECT allow_home_delivery FROM round_types WHERE id = ${roundTypeId}`;
      if (!rt.length || !rt[0].allow_home_delivery) {
        return NextResponse.json({ error: "משלוח עד הבית לא מאופשר לסבב זה" }, { status: 400 });
      }
      await sql`
        UPDATE orders SET is_home_delivery = TRUE, delivery_address = ${address}, pickup_point_id = NULL
        WHERE id = ${id}`;
    } else {
      const pickupPointId = Number(body.pickupPointId);
      const point = await sql`
        SELECT id FROM pickup_points
        WHERE id = ${pickupPointId} AND round_type_id = ${roundTypeId} AND is_active = TRUE`;
      if (!point.length) return NextResponse.json({ error: "נקודת איסוף לא תקינה" }, { status: 400 });
      await sql`
        UPDATE orders SET is_home_delivery = FALSE, pickup_point_id = ${pickupPointId}, delivery_address = ''
        WHERE id = ${id}`;
    }
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  await sql`DELETE FROM orders WHERE id = ${Number(params.id)}`;
  return NextResponse.json({ ok: true });
}
