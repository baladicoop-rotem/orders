import { sql } from "./db";
import { formatDateHe, formatPrice, formatWeekdayAr } from "./types";

// Inherited from Walaja. Only the supplier order summary is left here.
// Phase 4 of docs/PLAN.md replaces it with the purchase plan in whole purchase
// units (src/lib/domain.ts purchasePlan).

export type Row = Record<string, unknown>;

// manual = the existing supplier_deductions row, for ad-hoc extras on top of auto.
// Can be negative to represent an addition to what's owed (e.g. a shortfall
// discovered after the fact) rather than a deduction — net total is always
// gross - auto - manual, so a negative manual increases it.
export type SupplierDeduction = { auto: number; manual: number; notes: string };

export async function getSupplierOrderSummary(deliveryDate: string) {
  const [summary, deductionRows, suppliers] = await Promise.all([
    // Product totals for suppliers (packing/procurement list). Resolves the
    // supplier via oi.supplier_id (the id snapshotted at order time) rather
    // than the oi.supplier text alone, so a later supplier rename doesn't
    // orphan past orders from their current display name — falls back to
    // the text snapshot for legacy rows placed before that column existed.
    sql`
      SELECT oi.product_name_he, oi.product_name_ar, COALESCE(s.name, oi.supplier) AS supplier,
             SUM(oi.quantity)::int AS total_qty,
             SUM(oi.quantity * oi.unit_price) AS total_amount,
             SUM(oi.quantity * oi.packaging_deduction) AS line_auto_deduction
      FROM order_items oi
      JOIN orders o ON oi.order_id = o.id
      LEFT JOIN suppliers s ON s.id = oi.supplier_id
      WHERE o.delivery_date = ${deliveryDate}
      GROUP BY oi.product_name_he, oi.product_name_ar, COALESCE(s.name, oi.supplier)
      ORDER BY COALESCE(s.name, oi.supplier), oi.product_name_he`,
    sql`SELECT supplier_name, amount, notes FROM supplier_deductions WHERE delivery_date = ${deliveryDate}`,
    sql`SELECT name, name_ar, phone FROM suppliers`,
  ]);

  const manualBySupplier = new Map<string, { amount: number; notes: string }>();
  for (const r of deductionRows as Row[]) {
    manualBySupplier.set(r.supplier_name as string, { amount: Number(r.amount), notes: (r.notes as string) || "" });
  }

  const phones = new Map<string, string>();
  const namesAr = new Map<string, string>();
  for (const r of suppliers as Row[]) {
    phones.set(r.name as string, (r.phone as string) || "");
    namesAr.set(r.name as string, (r.name_ar as string) || "");
  }

  const supplierGroups = new Map<string, Row[]>();
  const autoBySupplier = new Map<string, number>();
  for (const r of summary as Row[]) {
    const key = (r.supplier as string) || "כללי";
    if (!supplierGroups.has(key)) supplierGroups.set(key, []);
    supplierGroups.get(key)!.push(r);
    autoBySupplier.set(key, (autoBySupplier.get(key) || 0) + Number(r.line_auto_deduction));
  }

  const deductions = new Map<string, SupplierDeduction>();
  for (const key of Array.from(supplierGroups.keys())) {
    const manual = manualBySupplier.get(key);
    deductions.set(key, {
      auto: autoBySupplier.get(key) || 0,
      manual: manual?.amount || 0,
      notes: manual?.notes || "",
    });
  }

  return { supplierGroups, deductions, phones, namesAr };
}

export function buildSupplierWhatsAppText(
  deliveryDate: string,
  supplierName: string,
  supplierNameAr: string,
  rows: Row[],
  deduction: SupplierDeduction
): string {
  const grossTotal = rows.reduce((s, r) => s + Number(r.total_amount), 0);
  const netTotal = grossTotal - deduction.auto - deduction.manual;
  const lines: string[] = [
    `مرحباً ${supplierNameAr || supplierName}،`,
    `طلبية من أهالي القرية ليوم ${formatWeekdayAr(deliveryDate)} (${formatDateHe(deliveryDate)}):`,
    "",
  ];

  for (const r of rows) {
    const name = (r.product_name_ar as string) || (r.product_name_he as string);
    lines.push(`${name},  ${r.total_qty}`);
  }

  lines.push("", `*المبلغ المستحق: ${formatPrice(netTotal)}*`, "", "شكراً!");
  return lines.join("\n");
}
