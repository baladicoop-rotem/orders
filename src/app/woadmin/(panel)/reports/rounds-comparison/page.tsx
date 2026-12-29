import { sql } from "@/lib/db";
import { dateKey } from "@/lib/types";
import RoundsComparisonManager, {
  RoundSummary,
  BreakdownRow,
  CustomerRow,
} from "@/components/RoundsComparisonManager";

export const dynamic = "force-dynamic";

const RANGE_OPTIONS = ["12", "20", "50", "all"];
const ROUND_TYPE_OPTIONS = ["all", "regular", "tel_aviv"];

export default async function RoundsComparisonPage({
  searchParams,
}: {
  searchParams: { roundType?: string; range?: string };
}) {
  const roundType = ROUND_TYPE_OPTIONS.includes(searchParams.roundType || "") ? searchParams.roundType! : "all";
  const range = RANGE_OPTIONS.includes(searchParams.range || "") ? searchParams.range! : "12";
  // "all" range: a community round-buying app won't realistically exceed a
  // few hundred completed rounds, so a large fixed cap stands in for "no limit"
  // without needing a separate unbounded-query branch.
  const limit = range === "all" ? 1000 : Number(range);

  const rounds = (await sql`
    SELECT o.delivery_date, r.slug AS round_slug,
           COUNT(*)::int AS order_count,
           COALESCE(SUM(o.total_amount), 0) AS total_amount
    FROM orders o
    JOIN round_types r ON r.id = o.round_type_id
    WHERE o.delivery_date IS NOT NULL
      AND o.delivery_date < CURRENT_DATE
      AND (${roundType} = 'all' OR r.slug = ${roundType})
    GROUP BY o.delivery_date, r.slug
    ORDER BY o.delivery_date DESC
    LIMIT ${limit}`) as { delivery_date: string; round_slug: string; order_count: number; total_amount: number }[];

  if (!rounds.length) {
    return (
      <main>
        <h1 className="text-2xl font-bold mb-4">השוואת סבבים</h1>
        <p className="text-stone-500">אין עדיין סבבים שהסתיימו להשוואה.</p>
      </main>
    );
  }

  // Chronological (oldest first) for left-to-right chart reading; every
  // breakdown query below is scoped to exactly this set of dates so all
  // charts stay in sync with each other and with the round-type/range filters.
  const orderedRounds = [...rounds].sort((a, b) => dateKey(a.delivery_date).localeCompare(dateKey(b.delivery_date)));
  const roundDates = rounds.map((r) => r.delivery_date);

  const [categoryRows, supplierRows, volunteerRows, pickupRows, customerRows] = await Promise.all([
    sql`
      SELECT o.delivery_date, COALESCE(c.name_he, 'ללא קטגוריה') AS name,
             SUM(oi.quantity * oi.unit_price) AS total
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      LEFT JOIN products p ON p.id = oi.product_id
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE o.delivery_date = ANY(${roundDates})
      GROUP BY o.delivery_date, COALESCE(c.name_he, 'ללא קטגוריה')`,
    // Same oi.supplier_id-first resolution as getSupplierOrderSummary/getSupplierBalances
    // (src/lib/reports.ts), so a supplier rename doesn't split its totals across names.
    sql`
      SELECT o.delivery_date, COALESCE(s.name, oi.supplier) AS name,
             SUM(oi.quantity * oi.unit_price) AS total
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      LEFT JOIN suppliers s ON s.id = oi.supplier_id
      WHERE o.delivery_date = ANY(${roundDates})
      GROUP BY o.delivery_date, COALESCE(s.name, oi.supplier)`,
    // Same volunteer resolution as getVolunteerAssignments (src/lib/reports.ts):
    // pickup orders via that date's pickup_point_assignments, home deliveries via orders.volunteer_id.
    sql`
      SELECT delivery_date, name, SUM(total) AS total FROM (
        SELECT o.delivery_date AS delivery_date, COALESCE(pv.name, 'טרם שובץ מתנדב/ת') AS name, o.total_amount AS total
        FROM orders o
        JOIN pickup_points pp ON pp.id = o.pickup_point_id
        LEFT JOIN pickup_point_assignments a ON a.pickup_point_id = pp.id AND a.delivery_date = o.delivery_date
        LEFT JOIN users pv ON pv.id = a.volunteer_id
        WHERE o.delivery_date = ANY(${roundDates}) AND o.is_home_delivery = FALSE

        UNION ALL

        SELECT o.delivery_date AS delivery_date, COALESCE(v.name, 'טרם שובץ מתנדב/ת') AS name, o.total_amount AS total
        FROM orders o
        LEFT JOIN users v ON v.id = o.volunteer_id
        WHERE o.delivery_date = ANY(${roundDates}) AND o.is_home_delivery = TRUE
      ) x
      GROUP BY delivery_date, name`,
    // Pickup points display via neighborhood, same convention as reports.ts; home
    // deliveries have no pickup point so they get their own synthetic bucket.
    sql`
      SELECT delivery_date, name, SUM(cnt)::int AS total FROM (
        SELECT o.delivery_date AS delivery_date, pp.neighborhood AS name, COUNT(*) AS cnt
        FROM orders o
        JOIN pickup_points pp ON pp.id = o.pickup_point_id
        WHERE o.delivery_date = ANY(${roundDates}) AND o.is_home_delivery = FALSE
        GROUP BY o.delivery_date, pp.neighborhood

        UNION ALL

        SELECT o.delivery_date AS delivery_date, 'משלוח לבית' AS name, COUNT(*) AS cnt
        FROM orders o
        WHERE o.delivery_date = ANY(${roundDates}) AND o.is_home_delivery = TRUE
        GROUP BY o.delivery_date
      ) x
      GROUP BY delivery_date, name`,
    // A customer is "new" in a round if that round is the earliest delivery_date
    // across ALL of their orders ever (not just the ones in the selected range).
    sql`
      WITH first_order AS (
        SELECT customer_id, MIN(delivery_date) AS first_date
        FROM orders
        WHERE customer_id IS NOT NULL AND delivery_date IS NOT NULL
        GROUP BY customer_id
      )
      SELECT o.delivery_date,
             COUNT(DISTINCT o.customer_id) FILTER (WHERE o.delivery_date = fo.first_date) AS new_customers,
             COUNT(DISTINCT o.customer_id) FILTER (WHERE o.delivery_date > fo.first_date) AS returning_customers
      FROM orders o
      JOIN first_order fo ON fo.customer_id = o.customer_id
      WHERE o.delivery_date = ANY(${roundDates})
      GROUP BY o.delivery_date`,
  ]) as [
    { delivery_date: string; name: string; total: number }[],
    { delivery_date: string; name: string; total: number }[],
    { delivery_date: string; name: string; total: number }[],
    { delivery_date: string; name: string; total: number }[],
    { delivery_date: string; new_customers: number; returning_customers: number }[],
  ];

  const roundSummaries: RoundSummary[] = orderedRounds.map((r) => ({
    date: dateKey(r.delivery_date),
    roundSlug: r.round_slug,
    orderCount: r.order_count,
    totalAmount: Number(r.total_amount),
  }));

  const toBreakdown = (rows: { delivery_date: string; name: string; total: number }[]): BreakdownRow[] =>
    rows.map((r) => ({ date: dateKey(r.delivery_date), name: r.name, value: Number(r.total) }));

  const customerRowsMapped: CustomerRow[] = customerRows.map((r) => ({
    date: dateKey(r.delivery_date),
    newCustomers: Number(r.new_customers),
    returningCustomers: Number(r.returning_customers),
  }));

  return (
    <RoundsComparisonManager
      rounds={roundSummaries}
      categoryRows={toBreakdown(categoryRows)}
      supplierRows={toBreakdown(supplierRows)}
      volunteerRows={toBreakdown(volunteerRows)}
      pickupRows={toBreakdown(pickupRows)}
      customerRows={customerRowsMapped}
      roundType={roundType}
      range={range}
    />
  );
}
