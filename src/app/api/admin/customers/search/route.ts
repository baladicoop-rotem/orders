// Customer picker: by name, any phone (digits) or any email.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  if (q.length < 2) return NextResponse.json({ customers: [] });
  const digits = q.replace(/\D/g, "");
  const like = `%${q.toLowerCase()}%`;
  const rows = await sql`
    SELECT DISTINCT c.id, c.name, c.phone, c.email, c.status, c.is_duty_participant
    FROM customers c LEFT JOIN customer_contacts cc ON cc.customer_id = c.id
    WHERE c.merged_into_id IS NULL AND (
      lower(c.name) LIKE ${like} OR lower(c.email) LIKE ${like} OR lower(cc.value) LIKE ${like}
      OR (${digits.length >= 3} AND (c.phone_digits LIKE ${"%" + digits + "%"} OR (cc.kind = 'phone' AND cc.value_key LIKE ${"%" + digits + "%"})))
    )
    ORDER BY c.name LIMIT 20`;
  rows.sort((a, b) => String(a.name).localeCompare(String(b.name), "he"));
  return NextResponse.json({ customers: rows });
}
