import { sql } from "./db";
import {
  CashTransfer,
  CashTransferEntityType,
  cashTransferSideLabel,
  dateKey,
  formatDateHe,
  formatPrice,
  formatWeekdayAr,
  formatWeekdayHe,
  roundDateLabel,
} from "./types";
import { wrap } from "./emails";

// Same fixed custom-domain reasoning as CUSTOMER_FACING_ORIGIN in
// SettingsForm.tsx — this builds an email on the server, so there's no
// window.location to derive it from, and it must always point at the real
// domain regardless of which URL an admin happened to sign in through.
const ADMIN_ORIGIN = process.env.NEXT_PUBLIC_SITE_URL || "https://baladi-orders.vercel.app";

export type Row = Record<string, unknown>;

export type PickupGroup = { pointName: string; address: string; phone: string; contactName: string; rows: Row[] };

export type VolunteerGroup = {
  // Null only for the UNASSIGNED_VOLUNTEER group — there's no real user to
  // attribute a cash transfer to until an admin assigns one.
  volunteerId: number | null;
  phone: string;
  // Keyed by pickup_point_id, not the point's display name — the name
  // (sourced from neighborhood) is only for display and isn't guaranteed
  // unique, so keying by it could silently merge two different points.
  pickupGroups: Map<number, PickupGroup>;
  homeDeliveries: Row[];
};

export const UNASSIGNED_VOLUNTEER = "טרם שובץ מתנדב/ת";

export async function getVolunteerAssignments(deliveryDate: string) {
  const [byPickup, deliveries] = await Promise.all([
    // Orders per pickup point, with that round's assigned volunteer
    sql`
      SELECT p.id AS pickup_point_id, p.neighborhood AS pickup_name, p.address AS pickup_point_address,
             p.phone AS pickup_point_phone, p.contact_name AS pickup_point_contact_name,
             pv.id AS pickup_volunteer_id, pv.name AS pickup_volunteer_name, pv.phone AS pickup_volunteer_phone,
             o.order_number, o.customer_name, o.phone, o.total_amount, o.id
      FROM orders o
      JOIN pickup_points p ON o.pickup_point_id = p.id
      LEFT JOIN pickup_point_assignments a ON a.pickup_point_id = p.id AND a.delivery_date = o.delivery_date
      LEFT JOIN users pv ON pv.id = a.volunteer_id
      WHERE o.delivery_date = ${deliveryDate} AND o.is_home_delivery = FALSE
      ORDER BY p.id, o.order_number`,
    // Home deliveries
    sql`
      SELECT o.order_number, o.customer_name, o.phone, o.delivery_address, o.total_amount,
             v.id AS volunteer_id, v.name AS volunteer_name, v.phone AS volunteer_phone, o.id
      FROM orders o
      LEFT JOIN users v ON v.id = o.volunteer_id
      WHERE o.delivery_date = ${deliveryDate} AND o.is_home_delivery = TRUE
      ORDER BY o.order_number`,
  ]);

  const volunteerGroups = new Map<string, VolunteerGroup>();
  const getVolunteerGroup = (name: string, phone: string, volunteerId: number | null) => {
    if (!volunteerGroups.has(name)) {
      volunteerGroups.set(name, { volunteerId, phone, pickupGroups: new Map(), homeDeliveries: [] });
    }
    return volunteerGroups.get(name)!;
  };
  for (const r of byPickup as Row[]) {
    const group = getVolunteerGroup(
      (r.pickup_volunteer_name as string) || UNASSIGNED_VOLUNTEER,
      (r.pickup_volunteer_phone as string) || "",
      (r.pickup_volunteer_id as number) ?? null
    );
    const pointId = r.pickup_point_id as number;
    const pointName = r.pickup_name as string;
    if (!group.pickupGroups.has(pointId)) {
      group.pickupGroups.set(pointId, {
        pointName,
        address: (r.pickup_point_address as string) || "",
        phone: (r.pickup_point_phone as string) || "",
        contactName: (r.pickup_point_contact_name as string) || "",
        rows: [],
      });
    }
    group.pickupGroups.get(pointId)!.rows.push(r);
  }
  for (const r of deliveries as Row[]) {
    const group = getVolunteerGroup(
      (r.volunteer_name as string) || UNASSIGNED_VOLUNTEER,
      (r.volunteer_phone as string) || "",
      (r.volunteer_id as number) ?? null
    );
    group.homeDeliveries.push(r);
  }
  const volunteerEntries = Array.from(volunteerGroups.entries()).sort(([a], [b]) => {
    if (a === UNASSIGNED_VOLUNTEER) return 1;
    if (b === UNASSIGNED_VOLUNTEER) return -1;
    return a.localeCompare(b, "he");
  });

  return { volunteerEntries };
}

export function volunteerGroupOrders(g: VolunteerGroup): Row[] {
  return Array.from(g.pickupGroups.values()).flatMap((pg) => pg.rows).concat(g.homeDeliveries);
}

export function volunteerGroupTotal(g: VolunteerGroup): number {
  return volunteerGroupOrders(g).reduce((s, r) => s + Number(r.total_amount), 0);
}

// Sent directly to a pickup point's own phone (pickup_points.phone), not the
// volunteer assigned to it — a heads-up for whoever runs that point on how
// many orders/how much cash to expect, independent of who ends up handing
// them out.
export function buildPickupPointWhatsAppText(
  deliveryDate: string,
  pg: PickupGroup,
  volunteerName: string,
  volunteerPhone: string
): string {
  const pointTotal = pg.rows.reduce((s, r) => s + Number(r.total_amount), 0);
  const lines: string[] = [
    `שלום${pg.contactName ? ` ${pg.contactName}` : ""},`,
    `סיכום חלוקה לנקודת האיסוף שלך (${pg.pointName}) ל${formatWeekdayHe(deliveryDate)} ${formatDateHe(deliveryDate)}:`,
    "",
  ];

  if (volunteerName && volunteerName !== UNASSIGNED_VOLUNTEER) {
    lines.push(`מחלק/ת: ${volunteerName}${volunteerPhone ? ` (${volunteerPhone})` : ""}`, "");
  }

  for (const r of pg.rows) {
    lines.push(`${r.customer_name},  ${formatPrice(Number(r.total_amount))},  ${r.phone}`);
  }

  lines.push("", `*סה"כ: ${formatPrice(pointTotal)} (${pg.rows.length} הזמנות)*`);
  return lines.join("\n");
}

// Per-point block for the volunteer/coordinator distribution texts: where
// the point is (name, whose place it's at, address) plus order count/total —
// no per-order breakdown, which the volunteer gets from the printed labels.
function pickupPointSummaryLines(pg: PickupGroup): string[] {
  const pointTotal = pg.rows.reduce((s, r) => s + Number(r.total_amount), 0);
  const lines = [`נקודת איסוף: ${pg.pointName} (${pg.rows.length} הזמנות · סה"כ ${formatPrice(pointTotal)})`];
  if (pg.contactName) lines.push(`אצל: ${pg.contactName}`);
  if (pg.address) lines.push(`כתובת: ${pg.address}`);
  return lines;
}

// Sent directly to the volunteer's own phone — just their slice of the
// distribution report, as opposed to buildAllVolunteersWhatsAppText's
// consolidated everyone-at-once summary sent to the coordinator.
export function buildVolunteerWhatsAppText(deliveryDate: string, volunteerName: string, group: VolunteerGroup): string {
  const lines: string[] = [
    `שלום ${volunteerName},`,
    `סיכום החלוקה שלך ל${formatWeekdayHe(deliveryDate)} ${formatDateHe(deliveryDate)}:`,
  ];

  for (const pg of Array.from(group.pickupGroups.values())) {
    lines.push("", ...pickupPointSummaryLines(pg));
  }

  if (group.homeDeliveries.length) {
    lines.push("", `משלוחים לבית (${group.homeDeliveries.length})`);
    for (const r of group.homeDeliveries) {
      lines.push(
        `${r.customer_name},  ${r.delivery_address},  ${r.phone},  ${formatPrice(Number(r.total_amount))}`
      );
    }
  }

  lines.push("", `*סה"כ: ${formatPrice(volunteerGroupTotal(group))}*`);
  return lines.join("\n");
}

export function buildAllVolunteersWhatsAppText(
  deliveryDate: string,
  volunteerEntries: [string, VolunteerGroup][]
): string {
  const lines: string[] = [`דו"ח חלוקה ל${formatWeekdayHe(deliveryDate)} ${formatDateHe(deliveryDate)}:`];
  let grandTotal = 0;

  for (const [volunteerName, group] of volunteerEntries) {
    lines.push("", `*${volunteerName}*${group.phone ? ` (${group.phone})` : ""}`);

    for (const pg of Array.from(group.pickupGroups.values())) {
      lines.push(...pickupPointSummaryLines(pg));
    }

    if (group.homeDeliveries.length) {
      lines.push(`משלוחים לבית (${group.homeDeliveries.length})`);
      for (const r of group.homeDeliveries) {
        lines.push(
          `${r.customer_name},  ${r.delivery_address},  ${r.phone},  ${formatPrice(Number(r.total_amount))}`
        );
      }
    }

    const groupTotal = volunteerGroupTotal(group);
    grandTotal += groupTotal;
    lines.push(`סה"כ ל${volunteerName}: ${formatPrice(groupTotal)}`);
  }

  lines.push("", `*סה"כ כולל: ${formatPrice(grandTotal)}*`);
  return lines.join("\n");
}

// auto = computed from products.has_packaging_deduction × settings.packaging_deduction_amount,
// snapshotted per order_items row and summed here — never manually edited.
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

export type SupplierPayment = {
  payer_label: string;
  delivery_date: string;
  amount: number;
  notes: string;
};

export type SupplierBalance = {
  supplier_name: string;
  supplier_id: number | null;
  phone: string;
  gross: number;
  autoDeduction: number;
  manualDeduction: number;
  owed: number;
  paid: number;
  balance: number;
  payments: SupplierPayment[];
};

// Running totals across ALL CLOSED rounds ever by default (not scoped to one
// delivery_date, unlike getSupplierOrderSummary) — "how much do we still owe
// this supplier overall, and who's paid them so far." A round counts as
// closed once its delivery_date has passed (same convention as the
// rounds-comparison report) — an open/future round's order_items already
// exist as soon as customers place orders, well before any cash is
// collected, so including it here would show phantom "owed" amounts for a
// round that hasn't actually happened yet. Pass deliveryDate to scope every
// figure (gross, deductions, payments) down to a single round instead
// (closed or not — used by the bookkeeping page's per-round view, where the
// admin explicitly chose that round) instead.
export async function getSupplierBalances(deliveryDate?: string): Promise<SupplierBalance[]> {
  const [grossRows, deductionRows, suppliers, paymentRows] = await Promise.all([
    // Same oi.supplier_id-first resolution as getSupplierOrderSummary, so a
    // supplier rename doesn't split its running balance across an old and a
    // new name.
    deliveryDate
      ? sql`
          SELECT COALESCE(s.name, oi.supplier) AS supplier, SUM(oi.quantity * oi.unit_price) AS total,
                 SUM(oi.quantity * oi.packaging_deduction) AS auto_deduction
          FROM order_items oi
          JOIN orders o ON o.id = oi.order_id
          LEFT JOIN suppliers s ON s.id = oi.supplier_id
          WHERE o.delivery_date = ${deliveryDate}
          GROUP BY COALESCE(s.name, oi.supplier)`
      : sql`
          SELECT COALESCE(s.name, oi.supplier) AS supplier, SUM(oi.quantity * oi.unit_price) AS total,
                 SUM(oi.quantity * oi.packaging_deduction) AS auto_deduction
          FROM order_items oi
          JOIN orders o ON o.id = oi.order_id
          LEFT JOIN suppliers s ON s.id = oi.supplier_id
          WHERE o.delivery_date < CURRENT_DATE
          GROUP BY COALESCE(s.name, oi.supplier)`,
    deliveryDate
      ? sql`SELECT supplier_name, SUM(amount) AS total FROM supplier_deductions WHERE delivery_date = ${deliveryDate} GROUP BY supplier_name`
      : sql`SELECT supplier_name, SUM(amount) AS total FROM supplier_deductions WHERE delivery_date < CURRENT_DATE GROUP BY supplier_name`,
    sql`SELECT id, name, phone FROM suppliers`,
    // Every transfer that landed on this supplier — usually from a
    // volunteer, but could be straight from קופה (admin-only transfers with
    // no volunteer leg) or, in a refund-chain edge case, another supplier.
    deliveryDate
      ? sql`
          SELECT t.to_supplier_id AS supplier_id, t.amount, t.delivery_date, t.notes, t.from_type,
                 fv.name AS from_volunteer_name, fs.name AS from_supplier_name
          FROM cash_transfers t
          LEFT JOIN users fv ON fv.id = t.from_volunteer_id
          LEFT JOIN suppliers fs ON fs.id = t.from_supplier_id
          WHERE t.to_type = 'supplier' AND t.delivery_date = ${deliveryDate}`
      : sql`
          SELECT t.to_supplier_id AS supplier_id, t.amount, t.delivery_date, t.notes, t.from_type,
                 fv.name AS from_volunteer_name, fs.name AS from_supplier_name
          FROM cash_transfers t
          LEFT JOIN users fv ON fv.id = t.from_volunteer_id
          LEFT JOIN suppliers fs ON fs.id = t.from_supplier_id
          WHERE t.to_type = 'supplier' AND t.delivery_date < CURRENT_DATE`,
  ]);

  const nameToSupplier = new Map<string, { id: number; phone: string }>();
  for (const r of suppliers as Row[]) {
    nameToSupplier.set(r.name as string, { id: r.id as number, phone: (r.phone as string) || "" });
  }

  const deductionByName = new Map<string, number>();
  for (const r of deductionRows as Row[]) deductionByName.set(r.supplier_name as string, Number(r.total));

  const paymentsBySupplierId = new Map<number, SupplierPayment[]>();
  for (const r of paymentRows as Row[]) {
    const sid = r.supplier_id as number;
    if (!paymentsBySupplierId.has(sid)) paymentsBySupplierId.set(sid, []);
    paymentsBySupplierId.get(sid)!.push({
      payer_label: cashTransferSideLabel(
        r.from_type as CashTransferEntityType,
        (r.from_volunteer_name as string) || null,
        (r.from_supplier_name as string) || null
      ),
      delivery_date: dateKey(r.delivery_date),
      amount: Number(r.amount),
      notes: (r.notes as string) || "",
    });
  }

  const balances: SupplierBalance[] = [];
  for (const r of grossRows as Row[]) {
    const name = (r.supplier as string) || "כללי";
    const gross = Number(r.total);
    const autoDeduction = Number(r.auto_deduction);
    const manualDeduction = deductionByName.get(name) || 0;
    const owed = gross - autoDeduction - manualDeduction;
    const match = nameToSupplier.get(name);
    const payments = match ? paymentsBySupplierId.get(match.id) || [] : [];
    const paid = payments.reduce((s, p) => s + p.amount, 0);
    balances.push({
      supplier_name: name,
      supplier_id: match?.id ?? null,
      phone: match?.phone ?? "",
      gross,
      autoDeduction,
      manualDeduction,
      owed,
      paid,
      balance: owed - paid,
      payments,
    });
  }
  balances.sort((a, b) => a.supplier_name.localeCompare(b.supplier_name, "he"));
  return balances;
}

export type VolunteerCashSummary = {
  name: string;
  receivedFromCustomers: number;
  receivedFromKupa: number;
  refundToCustomers: number;
  toKupa: number;
  // Full received (all sources) minus full paid (all destinations) — kept
  // accurate even for a source/destination not broken into its own field
  // above (e.g. a rare transfer from/to a supplier).
  balance: number;
};

export type RoundReportData = {
  roundDate: string;
  roundLabel: string;
  ordersTotal: number;
  supplierPaymentTotal: number;
  packagingDeductionTotal: number;
  otherDeductionsTotal: number;
  roundKupaTotal: number;
  roundPackagingTotal: number;
  roundOtherExpenseTotal: number;
  volunteerRows: VolunteerCashSummary[];
  supplierBalances: SupplierBalance[];
  transfers: CashTransfer[];
};

export type AllRoundsCashTotals = {
  kupaTotal: number;
  packagingTotal: number;
  otherExpenseTotal: number;
};

export type RoundSummaryRow = {
  deliveryDate: string;
  roundSlug: string;
  ordersTotal: number;
  ordersBalance: number;
  supplierPaymentTotal: number;
  supplierBalance: number;
  volunteerBalance: number;
  packagingDeductionTotal: number;
  otherDeductionsTotal: number;
  roundKupaTotal: number;
  roundPackagingTotal: number;
  roundOtherExpenseTotal: number;
};

// One row per CLOSED round for the "כל הסבבים" bookkeeping overview —
// replaces showing the flat cash_transfers log at that zoom level (still
// shown/edited per-round). A round counts as closed once its delivery_date
// has passed (same convention as getSupplierBalances/rounds-comparison) — an
// open/future round already has orders (and thus a total) before any cash
// has actually been collected for it, so it's excluded here rather than
// showing a premature, still-changing row. orderRows alone drives which
// rounds appear (the other three are just per-date lookups keyed off it), so
// filtering it there is enough — no need to repeat the filter on all four.
// Aggregated with a handful of GROUP BY queries rather than calling
// getBookkeepingRoundReportData once per round, which would be an N+1 (that
// function alone issues 4 queries, one via getSupplierBalances).
export async function getAllRoundsSummary(): Promise<RoundSummaryRow[]> {
  const [orderRows, supplierRows, deductionRows, transferRows] = (await Promise.all([
    sql`
      SELECT o.delivery_date, r.slug AS round_slug,
             COALESCE(SUM(o.total_amount), 0) AS orders_total
      FROM orders o
      JOIN round_types r ON r.id = o.round_type_id
      WHERE o.delivery_date IS NOT NULL AND o.delivery_date < CURRENT_DATE
      GROUP BY o.delivery_date, r.slug`,
    sql`
      SELECT o.delivery_date,
             COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS gross,
             COALESCE(SUM(oi.quantity * oi.packaging_deduction), 0) AS auto_deduction
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      GROUP BY o.delivery_date`,
    sql`SELECT delivery_date, COALESCE(SUM(amount), 0) AS total FROM supplier_deductions GROUP BY delivery_date`,
    sql`
      SELECT delivery_date,
             COALESCE(SUM(amount) FILTER (WHERE to_type = 'kupa'), 0)
               - COALESCE(SUM(amount) FILTER (WHERE from_type = 'kupa'), 0) AS kupa_total,
             COALESCE(SUM(amount) FILTER (WHERE to_type = 'packaging'), 0)
               - COALESCE(SUM(amount) FILTER (WHERE from_type = 'packaging'), 0) AS packaging_total,
             COALESCE(SUM(amount) FILTER (WHERE to_type = 'other_expense'), 0) AS other_expense_total,
             COALESCE(SUM(amount) FILTER (WHERE from_type = 'customers'), 0) AS customers_received,
             COALESCE(SUM(amount) FILTER (WHERE to_type = 'supplier'), 0) AS supplier_paid,
             COALESCE(SUM(amount) FILTER (WHERE to_type = 'volunteer'), 0)
               - COALESCE(SUM(amount) FILTER (WHERE from_type = 'volunteer'), 0) AS volunteer_balance
      FROM cash_transfers
      GROUP BY delivery_date`,
  ])) as [Row[], Row[], Row[], Row[]];

  const grossByDate = new Map<string, { gross: number; auto: number }>();
  for (const r of supplierRows) {
    grossByDate.set(dateKey(r.delivery_date), { gross: Number(r.gross), auto: Number(r.auto_deduction) });
  }
  const manualByDate = new Map<string, number>();
  for (const r of deductionRows) manualByDate.set(dateKey(r.delivery_date), Number(r.total));
  const transfersByDate = new Map<
    string,
    { kupa: number; packaging: number; other: number; customersReceived: number; supplierPaid: number; volunteerBalance: number }
  >();
  for (const r of transferRows) {
    transfersByDate.set(dateKey(r.delivery_date), {
      kupa: Number(r.kupa_total),
      packaging: Number(r.packaging_total),
      other: Number(r.other_expense_total),
      customersReceived: Number(r.customers_received),
      supplierPaid: Number(r.supplier_paid),
      volunteerBalance: Number(r.volunteer_balance),
    });
  }

  return orderRows
    .map((r) => {
      const key = dateKey(r.delivery_date);
      const g = grossByDate.get(key) || { gross: 0, auto: 0 };
      const manual = manualByDate.get(key) || 0;
      const t =
        transfersByDate.get(key) ||
        { kupa: 0, packaging: 0, other: 0, customersReceived: 0, supplierPaid: 0, volunteerBalance: 0 };
      const ordersTotal = Number(r.orders_total);
      const supplierPaymentTotal = g.gross - g.auto - manual;
      return {
        deliveryDate: key,
        roundSlug: (r.round_slug as string) || "regular",
        ordersTotal,
        ordersBalance: ordersTotal - t.customersReceived,
        supplierPaymentTotal,
        supplierBalance: supplierPaymentTotal - t.supplierPaid,
        volunteerBalance: t.volunteerBalance,
        packagingDeductionTotal: g.auto,
        otherDeductionsTotal: manual,
        roundKupaTotal: t.kupa,
        roundPackagingTotal: t.packaging,
        roundOtherExpenseTotal: t.other,
      };
    })
    .sort((a, b) => b.deliveryDate.localeCompare(a.deliveryDate));
}

// One round's full bookkeeping snapshot — same figures/reduce logic as the
// on-screen round-filtered view in BookkeepingManager.tsx. Shared by the
// admin-triggered single-round report and the automated weekly report below.
export async function getBookkeepingRoundReportData(deliveryDate: string): Promise<RoundReportData> {
  const [roundInfo, transfers, supplierBalances, ordersTotalRows] = (await Promise.all([
    sql`
      SELECT r.slug AS round_slug FROM orders o
      JOIN round_types r ON r.id = o.round_type_id
      WHERE o.delivery_date = ${deliveryDate} LIMIT 1`,
    sql`
      SELECT t.*, fv.name AS from_volunteer_name, fs.name AS from_supplier_name,
             tv.name AS to_volunteer_name, ts.name AS to_supplier_name
      FROM cash_transfers t
      LEFT JOIN users fv ON fv.id = t.from_volunteer_id
      LEFT JOIN suppliers fs ON fs.id = t.from_supplier_id
      LEFT JOIN users tv ON tv.id = t.to_volunteer_id
      LEFT JOIN suppliers ts ON ts.id = t.to_supplier_id
      WHERE t.delivery_date = ${deliveryDate}
      ORDER BY t.id`,
    getSupplierBalances(deliveryDate),
    sql`SELECT COALESCE(SUM(total_amount), 0) AS total FROM orders WHERE delivery_date = ${deliveryDate}`,
  ])) as [{ round_slug: string }[], CashTransfer[], SupplierBalance[], { total: number }[]];

  const roundSlug = roundInfo[0]?.round_slug || "regular";

  const sum = (pred: (t: CashTransfer) => boolean) =>
    transfers.filter(pred).reduce((s, t) => s + Number(t.amount), 0);
  const roundKupaTotal = sum((t) => t.to_type === "kupa") - sum((t) => t.from_type === "kupa");
  const roundPackagingTotal = sum((t) => t.to_type === "packaging") - sum((t) => t.from_type === "packaging");
  const roundOtherExpenseTotal = sum((t) => t.to_type === "other_expense");

  type VolunteerAcc = VolunteerCashSummary & { receivedTotal: number; paidTotal: number };
  const volunteerSummaries = new Map<number, VolunteerAcc>();
  const getVolunteerSummary = (id: number, name: string) => {
    if (!volunteerSummaries.has(id)) {
      volunteerSummaries.set(id, {
        name,
        receivedFromCustomers: 0,
        receivedFromKupa: 0,
        refundToCustomers: 0,
        toKupa: 0,
        balance: 0,
        receivedTotal: 0,
        paidTotal: 0,
      });
    }
    return volunteerSummaries.get(id)!;
  };
  for (const t of transfers) {
    const amount = Number(t.amount);
    if (t.to_type === "volunteer" && t.to_volunteer_id) {
      const s = getVolunteerSummary(t.to_volunteer_id, t.to_volunteer_name || "");
      s.receivedTotal += amount;
      if (t.from_type === "kupa") s.receivedFromKupa += amount;
      if (t.from_type === "customers") s.receivedFromCustomers += amount;
    }
    if (t.from_type === "volunteer" && t.from_volunteer_id) {
      const s = getVolunteerSummary(t.from_volunteer_id, t.from_volunteer_name || "");
      s.paidTotal += amount;
      if (t.to_type === "kupa") s.toKupa += amount;
      if (t.to_type === "customers") s.refundToCustomers += amount;
    }
  }
  const volunteerRows = Array.from(volunteerSummaries.values())
    .map((v) => ({ ...v, balance: v.receivedTotal - v.paidTotal }))
    .sort((a, b) => a.name.localeCompare(b.name, "he"));

  return {
    roundDate: deliveryDate,
    roundLabel: roundDateLabel(deliveryDate, roundSlug),
    ordersTotal: Number(ordersTotalRows[0]?.total ?? 0),
    supplierPaymentTotal: supplierBalances.reduce((s, sb) => s + sb.owed, 0),
    packagingDeductionTotal: supplierBalances.reduce((s, sb) => s + sb.autoDeduction, 0),
    otherDeductionsTotal: supplierBalances.reduce((s, sb) => s + sb.manualDeduction, 0),
    roundKupaTotal,
    roundPackagingTotal,
    roundOtherExpenseTotal,
    volunteerRows,
    supplierBalances,
    transfers,
  };
}

// Running קופה/אריזות/הוצאות totals across ALL cash_transfers ever, no date
// filter — the "in addition, the totals across every round" addendum shown
// on both the single-round and weekly report emails.
export async function getAllRoundsCashTotals(): Promise<AllRoundsCashTotals> {
  const rows = (await sql`
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE to_type = 'kupa'), 0)
        - COALESCE(SUM(amount) FILTER (WHERE from_type = 'kupa'), 0) AS kupa_total,
      COALESCE(SUM(amount) FILTER (WHERE to_type = 'packaging'), 0)
        - COALESCE(SUM(amount) FILTER (WHERE from_type = 'packaging'), 0) AS packaging_total,
      COALESCE(SUM(amount) FILTER (WHERE to_type = 'other_expense'), 0) AS other_expense_total
    FROM cash_transfers`) as { kupa_total: number; packaging_total: number; other_expense_total: number }[];
  return {
    kupaTotal: Number(rows[0]?.kupa_total ?? 0),
    packagingTotal: Number(rows[0]?.packaging_total ?? 0),
    otherExpenseTotal: Number(rows[0]?.other_expense_total ?? 0),
  };
}

const reportTh = 'style="text-align:right;padding:4px 8px;border-bottom:2px solid #ccc;font-size:13px;"';
const reportTd = 'style="text-align:right;padding:4px 8px;border-bottom:1px solid #eee;font-size:13px;"';
// Same "still owed = red, settled = green" convention as the on-screen tables.
const balanceStyle = (owedStill: boolean) => (owedStill ? "color:#b91c1c;font-weight:bold;" : "color:#15803d;");
const reportTable = (headers: string[], rowsHtml: string) => `
<table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
  <thead><tr>${headers.map((h) => `<th ${reportTh}>${h}</th>`).join("")}</tr></thead>
  <tbody>${rowsHtml}</tbody>
</table>`;

// One round's section of a bookkeeping report email — heading, live-page
// link, KPI lines, and the volunteer/supplier/transfer tables. No envelope
// (wrap()) and no all-rounds/footer, so multiple can be concatenated for the
// weekly multi-round report.
function buildRoundSectionHtml(data: RoundReportData): string {
  const volunteerRowsHtml = data.volunteerRows.length
    ? data.volunteerRows
        .map(
          (v) => `
    <tr>
      <td ${reportTd}>${v.name}</td>
      <td ${reportTd}>${formatPrice(v.receivedFromCustomers)}</td>
      <td ${reportTd}>${formatPrice(v.receivedFromKupa)}</td>
      <td ${reportTd}>${formatPrice(v.refundToCustomers)}</td>
      <td ${reportTd}>${formatPrice(v.toKupa)}</td>
      <td ${reportTd} style="${balanceStyle(v.balance < 0)}">${formatPrice(v.balance)}</td>
    </tr>`
        )
        .join("")
    : `<tr><td ${reportTd} colspan="6">אין עדיין נתונים</td></tr>`;

  const supplierRowsHtml = data.supplierBalances.length
    ? data.supplierBalances
        .map(
          (sb) => `
    <tr>
      <td ${reportTd}>${sb.supplier_name}</td>
      <td ${reportTd}>${formatPrice(sb.owed)}</td>
      <td ${reportTd}>${formatPrice(sb.paid)}</td>
      <td ${reportTd} style="${balanceStyle(sb.balance > 0)}">${formatPrice(sb.balance)}</td>
    </tr>`
        )
        .join("")
    : `<tr><td ${reportTd} colspan="4">אין עדיין נתונים</td></tr>`;

  const transferRowsHtml = data.transfers.length
    ? data.transfers
        .map(
          (t) => `
    <tr>
      <td ${reportTd}>${cashTransferSideLabel(t.from_type, t.from_volunteer_name, t.from_supplier_name)}</td>
      <td ${reportTd}>${cashTransferSideLabel(t.to_type, t.to_volunteer_name, t.to_supplier_name)}</td>
      <td ${reportTd}>${formatPrice(Number(t.amount))}</td>
      <td ${reportTd}>${t.notes || ""}${t.is_auto_filled ? " (אוטומטי)" : ""}</td>
    </tr>`
        )
        .join("")
    : `<tr><td ${reportTd} colspan="4">אין העברות בסבב זה</td></tr>`;

  const link = `${ADMIN_ORIGIN}/woadmin/bookkeeping?date=${data.roundDate}`;

  return `
<h2 style="margin-bottom:4px;">${data.roundLabel}</h2>
<p><a href="${link}">לצפייה בעמוד החי</a></p>

<h3>נתוני הסבב</h3>
<p>
סה"כ הזמנות: <b>${formatPrice(data.ordersTotal)}</b><br/>
סה"כ תשלום לספקים: <b>${formatPrice(data.supplierPaymentTotal)}</b><br/>
סה"כ קיזוז אריזות: <b>${formatPrice(data.packagingDeductionTotal)}</b><br/>
סה"כ קיזוזים אחרים: <b>${formatPrice(data.otherDeductionsTotal)}</b><br/>
סה"כ בקופה (סבב זה): <b>${formatPrice(data.roundKupaTotal)}</b><br/>
סה"כ אריזות בפועל (סבב זה): <b>${formatPrice(data.roundPackagingTotal)}</b><br/>
סה"כ הוצאות שונות (סבב זה): <b>${formatPrice(data.roundOtherExpenseTotal)}</b>
</p>

<h3>סיכום לפי מתנדב/ת</h3>
${reportTable(["מתנדב/ת", "קיבל מהמזמינים", "קיבל מהקופה", "החזר למזמינים", "הועבר לקופה", "יתרה"], volunteerRowsHtml)}

<h3>סיכום לפי ספק</h3>
${reportTable(["ספק", "חייבים", "שולם", "יתרה"], supplierRowsHtml)}

<h3>כל ההעברות בסבב</h3>
${reportTable(["מקור", "יעד", "סכום", "הערות"], transferRowsHtml)}`;
}

const allRoundsSectionHtml = (t: AllRoundsCashTotals) => `
<h3>סה"כ מצטבר — כל הסבבים</h3>
<p>
סה"כ בקופה: <b>${formatPrice(t.kupaTotal)}</b><br/>
סה"כ אריזות בפועל: <b>${formatPrice(t.packagingTotal)}</b><br/>
סה"כ הוצאות שונות: <b>${formatPrice(t.otherExpenseTotal)}</b>
</p>`;

// Emailed snapshot of one round's bookkeeping (see BookkeepingManager.tsx for
// the identical on-screen version of the same figures) plus the all-rounds
// קופה/אריזות/הוצאות totals the admin asked to always include alongside it —
// the manual "שליחת דו"ח במייל" button on /woadmin/bookkeeping.
export function buildBookkeepingReportEmailHtml(
  data: RoundReportData & AllRoundsCashTotals & { sentByName: string; sentAt: string }
): string {
  return wrap(`
<h2 style="margin-bottom:4px;">דו"ח הנהלת חשבונות — ${data.roundLabel}</h2>
${allRoundsSectionHtml(data)}
${buildRoundSectionHtml(data)}

<hr style="border:none;border-top:1px solid #eee;margin:20px 0 8px;"/>
<p style="color:#888;font-size:12px;">נשלח על ידי ${data.sentByName} · ${data.sentAt}</p>`);
}

// Automated weekly variant (see the Friday auto-open-round cron): one section
// per round that finished in the past week (usually just one, but a
// coinciding Tel Aviv round would add a second), plus the same all-rounds
// addendum and a footer noting it was sent by the system, not a person.
export function buildWeeklyBookkeepingReportEmailHtml(args: {
  rounds: RoundReportData[];
  allRoundsTotals: AllRoundsCashTotals;
  sentAt: string;
}): string {
  const sections = args.rounds
    .map((r) => buildRoundSectionHtml(r))
    .join('<hr style="border:none;border-top:2px solid #ddd;margin:24px 0;"/>');

  return wrap(`
<h1 style="margin-bottom:4px;">דו"ח שבועי — הנהלת חשבונות</h1>
${allRoundsSectionHtml(args.allRoundsTotals)}
${sections}

<hr style="border:none;border-top:1px solid #eee;margin:20px 0 8px;"/>
<p style="color:#888;font-size:12px;">נשלח אוטומטית ע"י המערכת · ${args.sentAt}</p>`);
}
