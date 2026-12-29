import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ROUND_DATE_COOKIE, dateKey, resolveRoundDateParam } from "@/lib/types";
import ItemsReportManager, { ItemGroup } from "@/components/ItemsReportManager";

export const dynamic = "force-dynamic";

export default async function ItemsReportPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  const dates = (await sql`
    SELECT DISTINCT o.delivery_date, r.slug AS round_slug
    FROM orders o JOIN round_types r ON r.id = o.round_type_id
    WHERE o.delivery_date IS NOT NULL
    ORDER BY o.delivery_date DESC LIMIT 20`) as { delivery_date: string; round_slug: string }[];
  const cookieDate = cookies().get(ROUND_DATE_COOKIE)?.value;
  const selectedDate = resolveRoundDateParam(searchParams.date, cookieDate, dates);

  if (!selectedDate) {
    return (
      <main>
        <h1 className="text-2xl font-bold mb-4">דו&quot;ח לפי מוצר</h1>
        <p className="text-stone-500">אין עדיין הזמנות במערכת.</p>
      </main>
    );
  }

  const rows = await sql`
    SELECT oi.product_name_he, oi.product_name_ar, oi.quantity,
           o.id AS order_id, o.order_number, o.customer_name, o.phone,
           o.is_home_delivery, o.delivery_address, p.neighborhood AS pickup_name
    FROM order_items oi
    JOIN orders o ON oi.order_id = o.id
    LEFT JOIN pickup_points p ON o.pickup_point_id = p.id
    WHERE o.delivery_date = ${selectedDate}
    ORDER BY oi.product_name_he, o.order_number`;

  const groupsByProduct = new Map<string, ItemGroup>();
  for (const r of rows) {
    const key = r.product_name_he as string;
    if (!groupsByProduct.has(key)) {
      groupsByProduct.set(key, {
        productNameHe: r.product_name_he as string,
        productNameAr: (r.product_name_ar as string) || "",
        totalQty: 0,
        rows: [],
      });
    }
    const group = groupsByProduct.get(key)!;
    group.totalQty += r.quantity as number;
    group.rows.push({
      orderId: r.order_id as number,
      orderNumber: r.order_number as number,
      customerName: r.customer_name as string,
      phone: r.phone as string,
      quantity: r.quantity as number,
      destination: r.is_home_delivery ? `משלוח: ${r.delivery_address}` : (r.pickup_name as string) || "-",
    });
  }
  const groups = Array.from(groupsByProduct.values()).sort((a, b) => a.productNameHe.localeCompare(b.productNameHe, "he"));

  return (
    <ItemsReportManager
      dates={dates.map((d) => ({ date: dateKey(d.delivery_date), roundSlug: d.round_slug }))}
      selectedDate={selectedDate}
      groups={groups}
    />
  );
}
