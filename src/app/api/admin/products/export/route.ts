import { sql } from "@/lib/db";
import { csvResponse } from "@/lib/csv";

export const dynamic = "force-dynamic";

// The product list as UTF-8 CSV with a BOM, so Excel shows Hebrew correctly.
export async function GET() {
  const rows = await sql`
    SELECT p.id, p.name_he, p.short_name_he, p.price, c.name_he AS category, s.name AS supplier,
           p.source, pi.name AS purchase_item, pi.supplier_price, p.per_purchase_unit, p.is_available, p.sort_order
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN suppliers s ON s.id = p.supplier_id
    LEFT JOIN purchase_items pi ON pi.id = p.purchase_item_id
    ORDER BY c.sort_order NULLS LAST, p.sort_order, p.id`;
  const header = ["מזהה", "שם", "שם קצר", "מחיר", "קטגוריה", "ספק", "מקור", "פריט רכש", "מחיר לספק", "כמה ביחידת רכש", "זמין", "סדר"];
  return csvResponse(
    "products.csv",
    header,
    rows.map((r) => [
      r.id,
      r.name_he,
      r.short_name_he,
      r.price,
      r.category,
      r.supplier,
      r.source === "weekly_supplier" ? "ספק השבוע" : "מלאי",
      r.purchase_item,
      r.supplier_price,
      r.per_purchase_unit,
      r.is_available ? "כן" : "לא",
      r.sort_order,
    ]),
  );
}
