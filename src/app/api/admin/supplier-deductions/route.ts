import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const deliveryDate = String(b.delivery_date || "");
  const supplierName = String(b.supplier_name || "");
  const amount = Number(b.amount) || 0;
  const notes = String(b.notes || "");

  if (!deliveryDate || !supplierName) {
    return NextResponse.json({ error: "חסרים פרטי סבב/ספק" }, { status: 400 });
  }

  await sql`
    INSERT INTO supplier_deductions (delivery_date, supplier_name, amount, notes)
    VALUES (${deliveryDate}, ${supplierName}, ${amount}, ${notes})
    ON CONFLICT (delivery_date, supplier_name) DO UPDATE SET amount = ${amount}, notes = ${notes}`;

  return NextResponse.json({ ok: true });
}
