import { NextResponse } from "next/server";
import { sql, getSetting } from "@/lib/db";

export const dynamic = "force-dynamic";

// One-off backfill: some products had "יש קיזוז אריזה" turned on after orders
// for the current round already existed, so those order_items were snapshotted
// with packaging_deduction = 0. This recomputes it for not-yet-delivered
// rounds only (past rounds keep their original snapshot, per the
// no-retroactive-history rule in CLAUDE.md). Delete this route after running it once.
export async function GET() {
  const rate = Number(await getSetting("packaging_deduction_amount")) || 0;
  const rows = await sql`
    UPDATE order_items oi
    SET packaging_deduction = ${rate}
    FROM products p, orders o
    WHERE oi.product_id = p.id
      AND oi.order_id = o.id
      AND p.has_packaging_deduction = TRUE
      AND oi.packaging_deduction = 0
      AND o.delivery_date >= CURRENT_DATE
    RETURNING oi.id`;

  // Diagnostics: for not-yet-delivered orders, show per supplier how many
  // order_items are flagged (product.has_packaging_deduction) vs how many
  // of those actually carry a non-zero deduction right now.
  const diagnostics = await sql`
    SELECT oi.supplier,
           p.has_packaging_deduction AS product_flagged,
           COUNT(*)::int AS item_count,
           COUNT(*) FILTER (WHERE oi.packaging_deduction > 0)::int AS with_deduction,
           COUNT(*) FILTER (WHERE oi.packaging_deduction = 0)::int AS zero_deduction
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN products p ON p.id = oi.product_id
    WHERE o.delivery_date >= CURRENT_DATE
    GROUP BY oi.supplier, p.has_packaging_deduction
    ORDER BY oi.supplier`;

  return NextResponse.json({ ok: true, updated: rows.length, rate, diagnostics });
}
