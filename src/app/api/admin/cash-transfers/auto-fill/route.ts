import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getSupplierOrderSummary } from "@/lib/reports";

export const dynamic = "force-dynamic";

// Admin-only: this path is explicitly excluded from the volunteer
// cash-transfer allowlist in middleware.ts (isVolunteerCashTransferPath),
// so non-admins are already rejected before this handler runs.
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const deliveryDate = String(b.delivery_date || "");
  if (!deliveryDate) {
    return NextResponse.json({ error: "חסר סבב" }, { status: 400 });
  }

  // Refuse to run twice for the same round rather than silently creating
  // duplicate rows — admin must delete the existing auto-filled rows first.
  const existing = await sql`
    SELECT id FROM cash_transfers WHERE delivery_date = ${deliveryDate} AND is_auto_filled = TRUE LIMIT 1`;
  if (existing.length) {
    return NextResponse.json(
      {
        error:
          "כבר בוצע מילוי אוטומטי לסבב זה — יש למחוק את השורות הקיימות (מסומנות כאוטומטיות) לפני הרצה חוזרת",
      },
      { status: 409 }
    );
  }

  const [ordersRows, { supplierGroups, deductions }, supplierRows] = await Promise.all([
    sql`
      SELECT COUNT(*)::int AS n FROM orders WHERE delivery_date = ${deliveryDate}`,
    getSupplierOrderSummary(deliveryDate),
    sql`SELECT id, name FROM suppliers`,
  ]);

  const ordersCount = ordersRows[0].n as number;
  if (ordersCount === 0) {
    return NextResponse.json({ error: "אין הזמנות בסבב זה" }, { status: 400 });
  }

  const nameToSupplierId = new Map<string, number>();
  for (const r of supplierRows as { id: number; name: string }[]) nameToSupplierId.set(r.name, r.id);

  // A "(ספק)" suffix on a supplier's name (e.g. "אביב (ספק)") marks one paid
  // entirely outside cash_transfers — see AVIV_SUPPLIER_NAME in
  // BookkeepingManager.tsx and the integrity check in CLAUDE.md. Auto-fill
  // must never create a קופה→ספק transfer for one of these: it would just
  // be a phantom row that doesn't reflect how that supplier is actually
  // paid.
  const isPaidOutsideSystem = (name: string) => name.includes("(ספק)");

  // Per supplier, net of that round's deductions — same figure as
  // /woadmin/reports/suppliers' "סה״כ לתשלום לספק". Free-text supplier
  // names with no matching suppliers row (e.g. "כללי") can't be credited
  // to anyone, so they're skipped and reported back instead — same as a
  // supplier marked "(ספק)" (paid outside the system), reported separately
  // so the admin can tell the two reasons apart.
  const createdSuppliers: { name: string; amount: number }[] = [];
  const skippedSuppliers: { name: string; amount: number }[] = [];
  const excludedSuppliers: { name: string; amount: number }[] = [];
  // Summed across every supplier regardless of whether their own payment
  // transfer gets created below (skipped/excluded suppliers still had real
  // packaging_deduction snapshotted on their order_items) — this is the
  // round's total automatic packaging deduction, same figure
  // /woadmin/reports/suppliers shows per supplier.
  let totalPackagingDeduction = 0;

  for (const [name, rows] of Array.from(supplierGroups.entries())) {
    const grossTotal = rows.reduce((s, r) => s + Number(r.total_amount), 0);
    const deduction = deductions.get(name) || { auto: 0, manual: 0, notes: "" };
    totalPackagingDeduction += deduction.auto;
    const netTotal = grossTotal - deduction.auto - deduction.manual;
    const supplierId = nameToSupplierId.get(name);

    if (!supplierId) {
      if (netTotal > 0) skippedSuppliers.push({ name, amount: netTotal });
      continue;
    }
    if (netTotal <= 0) continue;
    if (isPaidOutsideSystem(name)) {
      excludedSuppliers.push({ name, amount: netTotal });
      continue;
    }

    await sql`
      INSERT INTO cash_transfers (delivery_date, from_type, to_type, to_supplier_id, amount, is_auto_filled)
      VALUES (${deliveryDate}, 'kupa', 'supplier', ${supplierId}, ${netTotal}, TRUE)`;
    createdSuppliers.push({ name, amount: netTotal });
  }

  // The round's total automatic packaging deduction is money withheld from
  // suppliers' payments on customers' behalf, not kept by קופה — represented
  // as a transfer from אריזות straight to מזמינים rather than through קופה.
  if (totalPackagingDeduction > 0) {
    await sql`
      INSERT INTO cash_transfers (delivery_date, from_type, to_type, amount, is_auto_filled)
      VALUES (${deliveryDate}, 'packaging', 'customers', ${totalPackagingDeduction}, TRUE)`;
  }

  return NextResponse.json({
    ok: true,
    suppliers: createdSuppliers,
    skippedSuppliers,
    excludedSuppliers,
    packagingAmount: totalPackagingDeduction,
  });
}
