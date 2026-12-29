// Creating and editing a customer's order for the open round (spec 3.3, 3.5).
// Everything a customer sends is re-derived here: prices and names come from
// the DB, availability from the round's suppliers and the surplus list, and
// the surcharge and totals from orderTotals(). The ledger charge
// (customer_transactions 'order_charge') is written in the same transaction
// as the order, so the two never disagree.
import { sql } from "./db";
import { orderTotals, type OrderTotals } from "./domain";
import { getSurchargeRule, getSurplus, openSupplierIds, type Customer, type OpenRound } from "./shop";

export type IncomingItem = { productId?: number; surplusItemId?: number; qty: number };

export type ResolvedLine = {
  /** "p:<productId>" or "s:<surplusItemId>", the same key the client cart uses. */
  key: string;
  productId: number | null;
  surplusItemId: number | null;
  name: string;
  supplierId: number | null;
  supplierName: string;
  source: string;
  purchaseItemId: number | null;
  perPurchaseUnit: number;
  supplierPrice: number | null;
  unitPrice: number;
  quantity: number;
  /**
   * Kept from the existing order because its supplier already closed: the
   * customer can no longer change it, whatever the client sends.
   */
  frozen: boolean;
};

export type ExistingOrder = { id: number; orderNumber: number; surchargeWaived: boolean };

const MAX_QTY = 99;

export async function getOrderFor(roundId: number, customerId: number): Promise<ExistingOrder | null> {
  const rows = await sql`
    SELECT id, order_number, surcharge_waived FROM orders WHERE round_id = ${roundId} AND customer_id = ${customerId}`;
  const o = rows[0];
  return o ? { id: o.id as number, orderNumber: o.order_number as number, surchargeWaived: Boolean(o.surcharge_waived) } : null;
}

function lineFromRow(r: Record<string, unknown>, frozen: boolean): ResolvedLine {
  const surplusItemId = (r.surplus_item_id as number) ?? null;
  const productId = (r.product_id as number) ?? null;
  return {
    key: surplusItemId ? `s:${surplusItemId}` : `p:${productId}`,
    productId,
    surplusItemId,
    name: r.product_name_he as string,
    supplierId: (r.supplier_id as number) ?? null,
    supplierName: r.supplier_name as string,
    source: r.source as string,
    purchaseItemId: (r.purchase_item_id as number) ?? null,
    perPurchaseUnit: Number(r.per_purchase_unit),
    supplierPrice: r.supplier_price == null ? null : Number(r.supplier_price),
    unitPrice: Number(r.unit_price),
    quantity: r.quantity as number,
    frozen,
  };
}

/** The lines of an existing order, with frozen set for those whose supplier has closed. */
export async function getExistingLines(round: OpenRound, orderId: number): Promise<ResolvedLine[]> {
  const openIds = new Set(openSupplierIds(round));
  const rows = await sql`SELECT * FROM order_items WHERE order_id = ${orderId} ORDER BY id`;
  return rows.map((r) =>
    lineFromRow(r, r.source === "weekly_supplier" && !openIds.has(r.supplier_id as number)),
  );
}

/**
 * Turns what the client sent into priced, validated lines. Frozen lines of
 * the existing order are kept as they are, and anything the client sent for
 * the same product is ignored. Items that can't be ordered come back in
 * `unavailable` (by cart key) rather than failing the whole request.
 */
export async function resolveLines(
  round: OpenRound,
  incoming: IncomingItem[],
  existingOrderId: number | null,
): Promise<{ lines: ResolvedLine[]; unavailable: string[] }> {
  const frozen = existingOrderId
    ? (await getExistingLines(round, existingOrderId)).filter((l) => l.frozen)
    : [];
  const frozenKeys = new Set(frozen.map((l) => l.key));

  // Merge duplicates and drop junk.
  const wanted = new Map<string, number>();
  for (const it of incoming) {
    const qty = Math.min(MAX_QTY, Math.floor(Number(it.qty) || 0));
    if (qty <= 0) continue;
    const key = it.surplusItemId ? `s:${Number(it.surplusItemId)}` : it.productId ? `p:${Number(it.productId)}` : "";
    if (!key || frozenKeys.has(key)) continue;
    wanted.set(key, Math.min(MAX_QTY, (wanted.get(key) || 0) + qty));
  }

  const productIds = Array.from(wanted.keys()).filter((k) => k.startsWith("p:")).map((k) => Number(k.slice(2)));
  const openIds = openSupplierIds(round);
  const surplusWanted = Array.from(wanted.keys()).some((k) => k.startsWith("s:"));

  const [products, surplus] = await Promise.all([
    productIds.length
      ? sql`
          SELECT p.id, p.name_he, p.price, p.source, p.supplier_id, COALESCE(s.name, '') AS supplier_name,
                 p.purchase_item_id, p.per_purchase_unit, pi.supplier_price
          FROM products p
          LEFT JOIN suppliers s ON s.id = p.supplier_id
          LEFT JOIN purchase_items pi ON pi.id = p.purchase_item_id
          WHERE p.id = ANY(${productIds}) AND p.is_available = TRUE
            AND (p.source = 'stock' OR (p.source = 'weekly_supplier' AND p.supplier_id = ANY(${openIds})))`
      : Promise.resolve([]),
    surplusWanted ? getSurplus(existingOrderId || 0) : Promise.resolve([]),
  ]);
  const productById = new Map(products.map((p) => [p.id as number, p]));
  const surplusById = new Map(surplus.map((s) => [s.id, s]));

  // Supplier snapshot for surplus lines comes from their product.
  const surplusProductIds = Array.from(wanted.keys())
    .filter((k) => k.startsWith("s:"))
    .map((k) => surplusById.get(Number(k.slice(2)))?.productId)
    .filter((id): id is number => id != null);
  const surplusProducts = surplusProductIds.length
    ? await sql`
        SELECT p.id, p.supplier_id, COALESCE(s.name, '') AS supplier_name
        FROM products p LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ANY(${surplusProductIds})`
    : [];
  const surplusProductById = new Map(surplusProducts.map((p) => [p.id as number, p]));

  const lines: ResolvedLine[] = [...frozen];
  const unavailable: string[] = [];
  for (const [key, qty] of Array.from(wanted.entries())) {
    const id = Number(key.slice(2));
    if (key.startsWith("p:")) {
      const p = productById.get(id);
      if (!p) {
        unavailable.push(key);
        continue;
      }
      lines.push({
        key,
        productId: id,
        surplusItemId: null,
        name: p.name_he as string,
        supplierId: (p.supplier_id as number) ?? null,
        supplierName: p.supplier_name as string,
        source: p.source as string,
        purchaseItemId: (p.purchase_item_id as number) ?? null,
        perPurchaseUnit: Number(p.per_purchase_unit),
        supplierPrice: p.supplier_price == null ? null : Number(p.supplier_price),
        unitPrice: Number(p.price),
        quantity: qty,
        frozen: false,
      });
    } else {
      const s = surplusById.get(id);
      if (!s || qty > s.remaining) {
        unavailable.push(key);
        continue;
      }
      const sp = surplusProductById.get(s.productId);
      lines.push({
        key,
        productId: s.productId,
        surplusItemId: id,
        name: s.name,
        supplierId: (sp?.supplier_id as number) ?? null,
        supplierName: (sp?.supplier_name as string) || "",
        source: "surplus",
        purchaseItemId: null,
        perPurchaseUnit: 1,
        supplierPrice: null,
        unitPrice: s.price,
        quantity: qty,
        frozen: false,
      });
    }
  }
  return { lines, unavailable };
}

export async function computeTotals(lines: ResolvedLine[], customer: { isDutyParticipant: boolean } | null, waived = false) {
  const rule = await getSurchargeRule();
  return orderTotals(
    lines.map((l) => ({ unitPrice: l.unitPrice, quantity: l.quantity })),
    { isParticipant: Boolean(customer?.isDutyParticipant), waived },
    rule,
  );
}

/**
 * Creates the customer's order for the round, or replaces the lines of the
 * one they already have, and keeps its ledger charge equal to -total. One
 * transaction: the order row (inserted if missing), its lines, its totals,
 * and the charge.
 */
export async function saveOrder(opts: {
  round: OpenRound;
  customer: Customer;
  lines: ResolvedLine[];
  totals: OrderTotals;
  notes: string;
  editedBy: "customer" | "admin";
}): Promise<{ orderId: number; orderNumber: number }> {
  const { round, customer, lines, totals, notes, editedBy } = opts;
  const roundId = round.id;
  const customerId = customer.id;

  const queries = [
    sql`
      INSERT INTO orders (order_number, round_id, customer_id, customer_name, phone, email)
      VALUES (nextval('order_number_seq'), ${roundId}, ${customerId}, ${customer.name}, ${customer.phone}, ${customer.email})
      ON CONFLICT (round_id, customer_id) DO NOTHING`,
    sql`DELETE FROM order_items WHERE order_id = (SELECT id FROM orders WHERE round_id = ${roundId} AND customer_id = ${customerId})`,
    ...lines.map(
      (l) => sql`
        INSERT INTO order_items (order_id, product_id, product_name_he, supplier_id, supplier_name, source,
                                 purchase_item_id, per_purchase_unit, supplier_price, unit_price, quantity, surplus_item_id)
        VALUES ((SELECT id FROM orders WHERE round_id = ${roundId} AND customer_id = ${customerId}),
                ${l.productId}, ${l.name}, ${l.supplierId}, ${l.supplierName}, ${l.source},
                ${l.purchaseItemId}, ${l.perPurchaseUnit}, ${l.supplierPrice}, ${l.unitPrice}, ${l.quantity}, ${l.surplusItemId})`,
    ),
    sql`
      UPDATE orders SET customer_name = ${customer.name}, phone = ${customer.phone}, email = ${customer.email},
             notes = ${notes}, items_total = ${totals.itemsTotal}, surcharge = ${totals.surcharge},
             total_amount = ${totals.total}, last_edited_by = ${editedBy}, last_edited_at = NOW()
      WHERE round_id = ${roundId} AND customer_id = ${customerId}`,
    sql`
      INSERT INTO customer_transactions (customer_id, round_id, order_id, type, amount, created_by)
      VALUES (${customerId}, ${roundId}, (SELECT id FROM orders WHERE round_id = ${roundId} AND customer_id = ${customerId}),
              'order_charge', ${-totals.total}, ${editedBy})
      ON CONFLICT (order_id, type)
        WHERE order_id IS NOT NULL AND type IN ('order_charge', 'shortage_credit', 'payment', 'discount')
      DO UPDATE SET amount = EXCLUDED.amount, updated_at = NOW()`,
    sql`SELECT id, order_number FROM orders WHERE round_id = ${roundId} AND customer_id = ${customerId}`,
  ];
  const results = await sql.transaction(queries);
  const row = (results[results.length - 1] as Record<string, unknown>[])[0];
  return { orderId: row.id as number, orderNumber: row.order_number as number };
}

/**
 * A customer cancelling their own order before it closes. Only while none of
 * its lines are frozen and nothing but the charge is on the ledger for it
 * (no payment or discount yet). Removes the charge with the order.
 */
export async function cancelOrder(round: OpenRound, order: ExistingOrder): Promise<string | null> {
  const lines = await getExistingLines(round, order.id);
  if (lines.some((l) => l.frozen)) return "ההזמנה כבר נסגרה אצל הספק ואי אפשר לבטל אותה. אפשר לפנות לצוות.";
  const other = await sql`
    SELECT 1 FROM customer_transactions WHERE order_id = ${order.id} AND type <> 'order_charge' LIMIT 1`;
  if (other.length) return "כבר נרשמו תנועות על ההזמנה הזו. לביטול יש לפנות לצוות.";
  await sql.transaction([
    sql`DELETE FROM customer_transactions WHERE order_id = ${order.id} AND type = 'order_charge'`,
    sql`DELETE FROM orders WHERE id = ${order.id}`,
  ]);
  return null;
}

/** What the client shows for a set of lines: the checkout summary and the thank-you page. */
export function summaryLines(lines: ResolvedLine[]) {
  return lines.map((l) => ({
    key: l.key,
    name: l.name,
    unitPrice: l.unitPrice,
    quantity: l.quantity,
    lineTotal: Math.round(l.unitPrice * l.quantity * 100) / 100,
    frozen: l.frozen,
  }));
}

/**
 * The customer's balance before this round's order: the current balance
 * with the order's own charge (if it has one yet) taken back out.
 */
export async function balanceBeforeOrder(customerId: number, orderId: number | null): Promise<number> {
  const rows = await sql`
    SELECT COALESCE(SUM(amount), 0) AS b,
           COALESCE(SUM(amount) FILTER (WHERE order_id = ${orderId ?? 0} AND type = 'order_charge'), 0) AS charge
    FROM customer_transactions WHERE customer_id = ${customerId}`;
  return Math.round((Number(rows[0].b) - Number(rows[0].charge)) * 100) / 100;
}
