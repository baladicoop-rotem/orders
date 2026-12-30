import { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { csvResponse } from "@/lib/csv";
import { dateKey } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const roundId = Number(req.nextUrl.searchParams.get("round"));
  const rows = await sql`
    SELECT o.order_number, o.customer_name, o.phone, o.email, o.items_total, o.surcharge, o.total_amount, o.notes,
           r.pickup_date,
           (SELECT string_agg(i.product_name_he || ' x' || i.quantity, '; ' ORDER BY i.id)
            FROM order_items i WHERE i.order_id = o.id) AS items
    FROM orders o JOIN rounds r ON r.id = o.round_id
    WHERE o.round_id = ${roundId}
    ORDER BY o.order_number`;
  const date = rows.length ? dateKey(rows[0].pickup_date) : "round";
  return csvResponse(
    `orders-${date}.csv`,
    ["מס' הזמנה", "שם", "טלפון", "מייל", "פריטים", "סכום מוצרים", "תוספת", "סכום ההזמנה", "הערות"],
    rows.map((r) => [r.order_number, r.customer_name, r.phone, r.email, r.items, r.items_total, r.surcharge, r.total_amount, r.notes]),
  );
}
