import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ROUND_DATE_COOKIE, dateKey, resolveRoundDateParam, roundDateLabel, User } from "@/lib/types";
import { getSessionRole } from "@/lib/auth";
import AssignmentsManager, { PickupPointRow, HomeDeliveryRow } from "@/components/AssignmentsManager";
import RoundDateSelect from "@/components/RoundDateSelect";

export const dynamic = "force-dynamic";

export default async function AssignmentsPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  const role = await getSessionRole();
  const dates = (await sql`
    SELECT DISTINCT o.delivery_date, r.slug AS round_slug
    FROM orders o JOIN round_types r ON r.id = o.round_type_id
    WHERE o.delivery_date IS NOT NULL
    ORDER BY o.delivery_date DESC LIMIT 20`) as { delivery_date: string; round_slug: string }[];
  const cookieDate = cookies().get(ROUND_DATE_COOKIE)?.value;
  const selectedDate = resolveRoundDateParam(searchParams.date, cookieDate, dates);
  const selectedRoundSlug = dates.find((d) => dateKey(d.delivery_date) === selectedDate)?.round_slug || "regular";

  const volunteers = (await sql`
    SELECT * FROM users WHERE is_active = TRUE AND is_volunteer = TRUE ORDER BY sort_order, id`) as User[];

  if (!selectedDate) {
    return (
      <main>
        <h1 className="text-2xl font-bold mb-4">שיבוץ מתנדבים</h1>
        <p className="text-stone-500">אין עדיין הזמנות במערכת.</p>
      </main>
    );
  }

  const [pickupPoints, homeDeliveries] = (await Promise.all([
    sql`
      SELECT p.id, p.neighborhood AS name, a.volunteer_id
      FROM pickup_points p
      JOIN round_types rt ON rt.id = p.round_type_id
      LEFT JOIN pickup_point_assignments a ON a.pickup_point_id = p.id AND a.delivery_date = ${selectedDate}
      WHERE p.is_active = TRUE AND rt.slug = ${selectedRoundSlug}
      ORDER BY p.id`,
    sql`
      SELECT id, order_number, customer_name, phone, delivery_address, volunteer_id
      FROM orders
      WHERE delivery_date = ${selectedDate} AND is_home_delivery = TRUE
      ORDER BY order_number`,
  ])) as [PickupPointRow[], HomeDeliveryRow[]];

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h1 className="text-2xl font-bold">שיבוץ מתנדבים — {roundDateLabel(selectedDate, selectedRoundSlug)}</h1>
        <RoundDateSelect
          value={selectedDate}
          basePath="/woadmin/assignments"
          options={dates.map((d) => ({
            value: dateKey(d.delivery_date),
            label: roundDateLabel(dateKey(d.delivery_date), d.round_slug),
          }))}
        />
      </div>

      <AssignmentsManager
        deliveryDate={selectedDate}
        pickupPoints={pickupPoints}
        homeDeliveries={homeDeliveries}
        volunteers={volunteers}
        isAdmin={!!role?.isAdmin}
      />
    </main>
  );
}
