// Purchasing (spec 4.7, 4.10, 4.11): what to buy from each supplier in whole
// purchase units and what it costs, the stock products to bring, the
// surplus left by rounding up, and the round's money summary.
//
// Quantities are what was actually supplied (supplied_quantity, else the
// ordered quantity), so after shortages are entered the amount to pay the
// supplier follows. Prices are the order-time snapshots on order_items.
import { sql } from "./db";
import { purchasePlan, type PurchaseItemInfo, type PurchaseLine } from "./domain";
import { formatPickupDate, formatPrice, siteUrl } from "./format";
import { dateKey } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;
const he = (a: string, b: string) => a.localeCompare(b, "he");

export type PlanRow = {
  key: string;
  name: string;
  wholeUnitsOnly: boolean;
  consumption: number;
  purchased: number;
  supplierPrice: number;
  cost: number;
  /** Products behind this purchase item and how many of each were ordered. */
  products: { name: string; quantity: number }[];
  surplus: { productId: number; name: string; quantity: number } | null;
};

export type SupplierPlan = {
  supplierId: number | null;
  supplierName: string;
  supplierPhone: string;
  rows: PlanRow[];
  cost: number;
  /** What customers pay for these lines. */
  sales: number;
};

export type StockLine = { supplierName: string; name: string; quantity: number };

type LineRow = {
  product_id: number | null;
  product_name_he: string;
  supplier_id: number | null;
  supplier_name: string;
  source: string;
  purchase_item_id: number | null;
  per_purchase_unit: string;
  supplier_price: string | null;
  unit_price: string;
  qty: number;
};

async function roundLines(roundId: number): Promise<LineRow[]> {
  return (await sql`
    SELECT i.product_id, i.product_name_he, i.supplier_id, i.supplier_name, i.source, i.purchase_item_id,
           i.per_purchase_unit, i.supplier_price, i.unit_price, COALESCE(i.supplied_quantity, i.quantity) AS qty
    FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE o.round_id = ${roundId}`) as LineRow[];
}

/** The weekly-supplier purchase plan of a round, one block per supplier. */
export async function getSupplierPlans(roundId: number): Promise<SupplierPlan[]> {
  const lines = (await roundLines(roundId)).filter((l) => l.source === "weekly_supplier" && l.qty > 0 && l.product_id);
  const itemIds = Array.from(new Set(lines.map((l) => l.purchase_item_id).filter((x): x is number => x != null)));
  const [items, suppliers] = await Promise.all([
    itemIds.length
      ? sql`SELECT id, name, supplier_id, supplier_price, whole_units_only FROM purchase_items WHERE id = ANY(${itemIds})`
      : Promise.resolve([]),
    sql`SELECT id, name, phone FROM suppliers`,
  ]);
  const itemById = new Map(items.map((i) => [i.id as number, i]));
  const supplierById = new Map(suppliers.map((s) => [s.id as number, s]));

  // Supplier price: the order-time snapshot (the latest one seen), else the current price.
  const info = new Map<number, PurchaseItemInfo>();
  for (const id of itemIds) {
    const snap = lines.find((l) => l.purchase_item_id === id && l.supplier_price != null)?.supplier_price;
    const it = itemById.get(id);
    info.set(id, { supplierPrice: Number(snap ?? it?.supplier_price ?? 0), wholeUnitsOnly: Boolean(it?.whole_units_only ?? true) });
  }

  // Group lines by the supplier that sells the purchase item (or the product).
  const bySupplier = new Map<string, LineRow[]>();
  for (const l of lines) {
    const it = l.purchase_item_id != null ? itemById.get(l.purchase_item_id) : null;
    const sid = (it?.supplier_id as number | undefined) ?? l.supplier_id;
    const key = sid != null ? `id:${sid}` : `name:${l.supplier_name}`;
    const g = bySupplier.get(key);
    if (g) g.push(l);
    else bySupplier.set(key, [l]);
  }

  const productNames = new Map(lines.map((l) => [l.product_id as number, l.product_name_he]));
  const plans: SupplierPlan[] = [];
  for (const [key, group] of Array.from(bySupplier.entries())) {
    const planLines: PurchaseLine[] = group.map((l) => ({
      productId: l.product_id as number,
      quantity: l.qty,
      purchaseItemId: l.purchase_item_id,
      perPurchaseUnit: Number(l.per_purchase_unit),
      unitPrice: Number(l.unit_price),
    }));
    const rows: PlanRow[] = purchasePlan(planLines, info).map((p) => {
      const members = group.filter((l) =>
        p.purchaseItemId != null ? l.purchase_item_id === p.purchaseItemId : `product:${l.product_id}` === p.key,
      );
      const products = new Map<string, number>();
      for (const m of members) products.set(m.product_name_he, (products.get(m.product_name_he) || 0) + m.qty);
      const it = p.purchaseItemId != null ? itemById.get(p.purchaseItemId) : null;
      return {
        key: p.key,
        name: (it?.name as string) || members[0].product_name_he,
        wholeUnitsOnly: p.purchaseItemId != null ? info.get(p.purchaseItemId)!.wholeUnitsOnly : true,
        consumption: p.consumption,
        purchased: p.purchased,
        supplierPrice: p.purchaseItemId != null ? info.get(p.purchaseItemId)!.supplierPrice : Number(members[0].unit_price),
        cost: p.cost,
        products: Array.from(products.entries()).map(([name, quantity]) => ({ name, quantity })),
        surplus: p.surplus ? { ...p.surplus, name: productNames.get(p.surplus.productId) || "" } : null,
      };
    });
    rows.sort((a, b) => he(a.name, b.name));
    const sid = key.startsWith("id:") ? Number(key.slice(3)) : null;
    const s = sid != null ? supplierById.get(sid) : null;
    plans.push({
      supplierId: sid,
      supplierName: (s?.name as string) || group[0].supplier_name || "ללא ספק",
      supplierPhone: (s?.phone as string) || "",
      rows,
      cost: r2(rows.reduce((t, r) => t + r.cost, 0)),
      sales: r2(group.reduce((t, l) => t + l.qty * Number(l.unit_price), 0)),
    });
  }
  return plans.sort((a, b) => he(a.supplierName, b.supplierName));
}

/** Stock products ordered in the round (spec 4.7), by supplier: to restock and to bring to the host. */
export async function getStockLines(roundId: number): Promise<StockLine[]> {
  const rows = await sql`
    SELECT i.supplier_name, i.product_name_he, SUM(i.quantity)::int AS qty
    FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE o.round_id = ${roundId} AND i.source = 'stock'
    GROUP BY i.supplier_name, i.product_name_he`;
  return rows
    .map((r) => ({ supplierName: (r.supplier_name as string) || "ללא ספק", name: r.product_name_he as string, quantity: r.qty as number }))
    .sort((a, b) => he(a.supplierName, b.supplierName) || he(a.name, b.name));
}

/** Money summary of a round (spec 4.11). */
export async function getRoundMoney(roundId: number, plans?: SupplierPlan[]) {
  const [o, credits, lines] = await Promise.all([
    sql`SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount), 0) AS total, COALESCE(SUM(surcharge), 0) AS surcharges FROM orders WHERE round_id = ${roundId}`,
    sql`SELECT COALESCE(SUM(amount), 0) AS c FROM customer_transactions WHERE round_id = ${roundId} AND type = 'shortage_credit'`,
    roundLines(roundId),
  ]);
  const p = plans ?? (await getSupplierPlans(roundId));
  const sum = (src: string) => r2(lines.filter((l) => l.source === src).reduce((t, l) => t + l.qty * Number(l.unit_price), 0));
  const weeklySales = sum("weekly_supplier");
  const weeklyCost = r2(p.reduce((t, x) => t + x.cost, 0));
  return {
    orders: o[0].n as number,
    /** Charged to customers, after shortage credits. */
    revenue: r2(Number(o[0].total) - Number(credits[0].c)),
    surcharges: Number(o[0].surcharges),
    weeklySales,
    weeklyCost,
    weeklyGap: r2(weeklySales - weeklyCost),
    stockSales: sum("stock"),
    surplusSales: sum("surplus"),
  };
}

/** Plain text for the supplier's WhatsApp: whole units and the amount. */
export function supplierWhatsAppText(plan: SupplierPlan, pickupDate: string): string {
  const units = plan.rows.map((r) => `${r.purchased} ${r.name}`).join("\n");
  return `שלום ${plan.supplierName},\nההזמנה של בלדי בקטמון ל${formatPickupDate(pickupDate)}:\n${units}\n\nסה״כ לתשלום: ${formatPrice(plan.cost)}\nתודה!`;
}

// ---------------------------------------------------------------- surplus

export type SurplusRow = {
  id: number;
  roundId: number;
  pickupDate: string;
  productId: number;
  name: string;
  price: number;
  quantity: number;
  sold: number;
  donated: number;
  remaining: number;
  showInShop: boolean;
  note: string;
};

export async function listSurplus(all = false): Promise<SurplusRow[]> {
  const rows = await sql`
    SELECT s.id, s.round_id, r.pickup_date, s.product_id, p.name_he, p.price, s.quantity, s.quantity_donated,
           s.show_in_shop, s.note,
           COALESCE((SELECT SUM(oi.quantity) FROM order_items oi WHERE oi.surplus_item_id = s.id), 0)::int AS sold
    FROM surplus_items s JOIN products p ON p.id = s.product_id JOIN rounds r ON r.id = s.round_id
    ORDER BY r.pickup_date DESC, s.id`;
  return rows
    .map((s) => ({
      id: s.id as number,
      roundId: s.round_id as number,
      pickupDate: dateKey(s.pickup_date),
      productId: s.product_id as number,
      name: s.name_he as string,
      price: Number(s.price),
      quantity: s.quantity as number,
      sold: s.sold as number,
      donated: s.quantity_donated as number,
      remaining: (s.quantity as number) - (s.sold as number) - (s.quantity_donated as number),
      showInShop: Boolean(s.show_in_shop),
      note: s.note as string,
    }))
    .filter((s) => all || s.remaining > 0);
}

/** "יש עודף למכירה: ..." for the group (spec 4.11). */
export function surplusMessage(rows: SurplusRow[]): string {
  const live = rows.filter((r) => r.remaining > 0 && r.showInShop);
  if (!live.length) return "";
  return `יש עודף למכירה:\n${live.map((r) => `${r.name} — ${r.remaining} (${formatPrice(r.price)})`).join("\n")}\n\nאפשר להזמין באתר: ${siteUrl()}`;
}

/**
 * Records the round's rounding-up leftovers on the surplus list: one row per
 * product, created or updated to the plan's quantity (never below what was
 * already sold or donated). Returns how many rows changed.
 */
export async function registerPlanSurplus(roundId: number): Promise<number> {
  const plans = await getSupplierPlans(roundId);
  const wanted = plans.flatMap((p) => p.rows.map((r) => r.surplus).filter((s): s is NonNullable<typeof s> => s != null));
  if (!wanted.length) return 0;
  const existing = await sql`
    SELECT s.id, s.product_id, s.quantity, s.quantity_donated,
           COALESCE((SELECT SUM(oi.quantity) FROM order_items oi WHERE oi.surplus_item_id = s.id), 0)::int AS sold
    FROM surplus_items s WHERE s.round_id = ${roundId}`;
  const byProduct = new Map(existing.map((e) => [e.product_id as number, e]));
  const queries = [];
  for (const w of wanted) {
    const e = byProduct.get(w.productId);
    if (!e) {
      queries.push(sql`INSERT INTO surplus_items (round_id, product_id, quantity, note) VALUES (${roundId}, ${w.productId}, ${w.quantity}, 'מעיגול הרכש')`);
    } else {
      const q = Math.max(w.quantity, (e.sold as number) + (e.quantity_donated as number));
      if (q !== e.quantity) queries.push(sql`UPDATE surplus_items SET quantity = ${q} WHERE id = ${e.id}`);
    }
  }
  if (queries.length) await sql.transaction(queries);
  return queries.length;
}

/**
 * Who hosts the round and where (the duty profile's distribution address, if
 * set, else the customer's address): shown only on signed-in duty and admin
 * screens and in the host's own group message (spec 4.8, 4.10).
 */
export async function getRoundHost(roundId: number) {
  const rows = await sql`
    SELECT c.name, c.phone, COALESCE(NULLIF(d.distribution_address, ''), c.address) AS address,
           p.name AS partner_name, p.phone AS partner_phone
    FROM duty_slots s JOIN customers c ON c.id = s.customer_id
    LEFT JOIN duty_profiles d ON d.customer_id = c.id
    LEFT JOIN customers p ON p.id = s.partner_customer_id
    WHERE s.round_id = ${roundId} AND s.kind = 'host'`;
  const r = rows[0];
  if (!r) return null;
  return {
    name: r.name as string,
    phone: r.phone as string,
    address: r.address as string,
    partnerName: (r.partner_name as string) || "",
    partnerPhone: (r.partner_phone as string) || "",
  };
}
