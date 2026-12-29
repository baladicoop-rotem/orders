import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { formatDateHe } from "@/lib/types";

export const dynamic = "force-dynamic";

function csvField(value: unknown): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get("date") || "";

  const orders = date
    ? await sql`
        SELECT o.*, p.neighborhood AS pickup_name, v.name AS volunteer_name
        FROM orders o
        LEFT JOIN pickup_points p ON o.pickup_point_id = p.id
        LEFT JOIN users v ON o.volunteer_id = v.id
        WHERE o.delivery_date = ${date}
        ORDER BY o.created_at DESC`
    : await sql`
        SELECT o.*, p.neighborhood AS pickup_name, v.name AS volunteer_name
        FROM orders o
        LEFT JOIN pickup_points p ON o.pickup_point_id = p.id
        LEFT JOIN users v ON o.volunteer_id = v.id
        ORDER BY o.created_at DESC`;

  const itemsByOrder = new Map<number, string>();
  if (orders.length) {
    const items = await sql`
      SELECT order_id, product_name_he, quantity FROM order_items
      WHERE order_id = ANY(${orders.map((o) => o.id)}) ORDER BY id`;
    for (const it of items) {
      const orderId = it.order_id as number;
      const line = `${it.quantity}x${it.product_name_he}`;
      itemsByOrder.set(orderId, itemsByOrder.has(orderId) ? `${itemsByOrder.get(orderId)}, ${line}` : line);
    }
  }

  const header = [
    "מס' הזמנה", "תאריך חלוקה", "שם", "טלפון", "מייל", "יעד", "מתנדב/ת",
    "פריטים", "סה\"כ", "הערות", "מייל אישור נשלח", "מייל תזכורת נשלח", "נוצרה",
  ];
  const lines = [header.map(csvField).join(",")];
  for (const o of orders) {
    const destination = o.is_home_delivery
      ? `משלוח לבית: ${o.delivery_address}`
      : (o.pickup_name as string) || "";
    lines.push(
      [
        o.order_number,
        o.delivery_date ? formatDateHe(o.delivery_date as string) : "",
        o.customer_name,
        o.phone,
        o.email,
        destination,
        o.volunteer_name ?? "",
        itemsByOrder.get(o.id as number) ?? "",
        o.total_amount,
        o.notes,
        o.confirmation_sent_at ? "כן" : "לא",
        o.reminder_sent_at ? "כן" : "לא",
        o.created_at ? formatDateHe(o.created_at as string) : "",
      ]
        .map(csvField)
        .join(",")
    );
  }

  const csv = "﻿" + lines.join("\r\n") + "\r\n";
  const today = new Date().toISOString().slice(0, 10);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="orders${date ? "-" + date : ""}-${today}.csv"`,
    },
  });
}
