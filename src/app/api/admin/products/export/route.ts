import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

function csvField(value: unknown): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET() {
  const rows = await sql`
    SELECT p.id, p.name_he, p.name_ar, c.name_he AS category_name, p.price, s.name AS supplier,
           p.max_qty, p.is_available, p.image_url, p.sort_order, p.has_packaging_deduction, p.description
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    LEFT JOIN suppliers s ON p.supplier_id = s.id
    ORDER BY c.sort_order, p.sort_order, p.id`;

  const header = [
    "מזהה", "שם (עברית)", "שם (ערבית)", "קטגוריה", "מחיר", "ספק/משפחה",
    "כמות מקסימלית", "זמין להזמנה", "קישור תמונה", "סדר תצוגה", "כולל אריזה", "תיאור",
  ];
  const lines = [header.map(csvField).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.id,
        r.name_he,
        r.name_ar,
        r.category_name ?? "",
        r.price,
        r.supplier,
        r.max_qty,
        r.is_available ? "כן" : "לא",
        r.image_url ?? "",
        r.sort_order,
        r.has_packaging_deduction ? "כן" : "לא",
        r.description ?? "",
      ]
        .map(csvField)
        .join(",")
    );
  }

  // Leading BOM so Excel opens the UTF-8 Hebrew/Arabic text correctly.
  const csv = "﻿" + lines.join("\r\n") + "\r\n";
  const date = new Date().toISOString().slice(0, 10);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="products-${date}.csv"`,
    },
  });
}
