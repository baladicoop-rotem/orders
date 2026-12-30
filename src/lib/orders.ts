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

export type ExistingOrder = { id: number; orderNumber: number; surchargeWaived: boolean; dutyParticipant: boolean };

const MAX_QTY = 99;

export async function getOrderFor(roundId: number, customerId: number): Promise<ExistingOrder | null> {
  const rows = await sql`
    SELECT id, order_number, surcharge_waived, duty_participant FROM orders
    WHERE round_id = ${roundId} AND customer_id = ${customerId}`;
  const o = rows[0];
  return o
    ? {
        id: o.id as number,
        orderNumber: o.order_number as number,
        surchargeWaived: Boolean(o.surcharge_waived),
        dutyParticipant: Boolean(o.duty_participant),
      }
    : null;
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

/**
 * Totals for a customer's lines. The participant flag is the existing
 * order's snapshot when there is one, else the customer's current flag.
 */
export async function computeTotals(
  lines: ResolvedLine[],
  customer: { isDutyParticipant: boolean } | null,
  existing: ExistingOrder | null,
) {
  const rule = await getSurchargeRule();
  return orderTotals(
    lines.map((l) => ({ unitPrice: l.unitPrice, quantity: l.quantity })),
    {
      isParticipant: existing ? existing.dutyParticipant : Boolean(customer?.isDutyParticipant),
      waived: existing?.surchargeWaived ?? false,
    },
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
      INSERT INTO orders (order_number, round_id, customer_id, customer_name, phone, email, duty_participant)
      VALUES (nextval('order_number_seq'), ${roundId}, ${customerId}, ${customer.name}, ${customer.phone}, ${customer.email},
              ${customer.isDutyParticipant})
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

// ---------------------------------------------------------------- admin edits
// Admin changes (spec 4.2, 4.4) work line by line instead of replacing the
// whole order, so a line keeps its snapshot price and its supplied
// quantity (shortage) when only something else changes.

/**
 * Recomputes an order's totals from its lines, with supplied quantities,
 * and syncs its 'order_charge' (-total) and 'shortage_credit' (+credit,
 * removed when there's none) ledger rows. The participant flag is the
 * order's own snapshot. Callers must have checked the round isn't locked.
 */
export async function syncOrderTotals(orderId: number, editedBy: "customer" | "admin", actor: string) {
  const [orders, lines, rule] = await Promise.all([
    sql`SELECT customer_id, round_id, duty_participant, surcharge_waived FROM orders WHERE id = ${orderId}`,
    sql`SELECT unit_price, quantity, supplied_quantity FROM order_items WHERE order_id = ${orderId}`,
    getSurchargeRule(),
  ]);
  const o = orders[0];
  if (!o) return null;
  const t = orderTotals(
    lines.map((l) => ({
      unitPrice: Number(l.unit_price),
      quantity: l.quantity as number,
      suppliedQuantity: l.supplied_quantity as number | null,
    })),
    { isParticipant: Boolean(o.duty_participant), waived: Boolean(o.surcharge_waived) },
    rule,
  );
  const upsert = (type: string, amount: number) => sql`
    INSERT INTO customer_transactions (customer_id, round_id, order_id, type, amount, created_by)
    VALUES (${o.customer_id}, ${o.round_id}, ${orderId}, ${type}, ${amount}, ${actor})
    ON CONFLICT (order_id, type)
      WHERE order_id IS NOT NULL AND type IN ('order_charge', 'shortage_credit', 'payment', 'discount')
    DO UPDATE SET amount = EXCLUDED.amount, updated_at = NOW()`;
  await sql.transaction([
    sql`UPDATE orders SET items_total = ${t.itemsTotal}, surcharge = ${t.surcharge}, total_amount = ${t.total},
               last_edited_by = ${editedBy}, last_edited_at = NOW()
        WHERE id = ${orderId}`,
    upsert("order_charge", -t.total),
    t.shortageCredit > 0
      ? upsert("shortage_credit", t.shortageCredit)
      : sql`DELETE FROM customer_transactions WHERE order_id = ${orderId} AND type = 'shortage_credit'`,
  ]);
  return t;
}

export type AdminLine = { id?: number; productId?: number; surplusItemId?: number; quantity: number };

/**
 * Makes an order's lines match `wanted`: lines with an id keep their
 * snapshot and change quantity (a supplied quantity above the new quantity
 * is clamped), missing ones are removed, new ones are snapshotted from the
 * product (any product: admins can add what the shop no longer offers) or
 * from a surplus item with enough left. Returns an error message, or null.
 */
export async function adminSetLines(orderId: number, wanted: AdminLine[]): Promise<string | null> {
  const existing = await sql`SELECT id, quantity, surplus_item_id FROM order_items WHERE order_id = ${orderId}`;
  const existingById = new Map(existing.map((l) => [l.id as number, l]));
  const keep = new Set<number>();
  const queries = [];

  const surplus = await getSurplus(orderId);
  const surplusById = new Map(surplus.map((s) => [s.id, s]));
  const surplusUse = new Map<number, number>();

  for (const w of wanted) {
    const qty = Math.min(MAX_QTY, Math.floor(Number(w.quantity) || 0));
    if (qty <= 0) continue;
    if (w.id && existingById.has(w.id)) {
      keep.add(w.id);
      const sid = existingById.get(w.id)!.surplus_item_id as number | null;
      // Hidden or used-up surplus isn't listed: an existing line keeps what it has.
      if (sid && surplusById.has(sid)) surplusUse.set(sid, (surplusUse.get(sid) || 0) + qty);
      queries.push(sql`
        UPDATE order_items SET quantity = ${qty},
               supplied_quantity = CASE WHEN supplied_quantity > ${qty} THEN ${qty} ELSE supplied_quantity END
        WHERE id = ${w.id} AND order_id = ${orderId}`);
    } else if (w.surplusItemId) {
      const s = surplusById.get(Number(w.surplusItemId));
      if (!s) return "פריט העודף כבר אינו זמין";
      surplusUse.set(s.id, (surplusUse.get(s.id) || 0) + qty);
      const p = await sql`
        SELECT p.supplier_id, COALESCE(sp.name, '') AS supplier_name
        FROM products p LEFT JOIN suppliers sp ON sp.id = p.supplier_id WHERE p.id = ${s.productId}`;
      queries.push(sql`
        INSERT INTO order_items (order_id, product_id, product_name_he, supplier_id, supplier_name, source,
                                 per_purchase_unit, unit_price, quantity, surplus_item_id)
        VALUES (${orderId}, ${s.productId}, ${s.name}, ${p[0]?.supplier_id ?? null}, ${p[0]?.supplier_name ?? ""},
                'surplus', 1, ${s.price}, ${qty}, ${s.id})`);
    } else if (w.productId) {
      const rows = await sql`
        SELECT p.id, p.name_he, p.price, p.source, p.supplier_id, COALESCE(s.name, '') AS supplier_name,
               p.purchase_item_id, p.per_purchase_unit, pi.supplier_price
        FROM products p
        LEFT JOIN suppliers s ON s.id = p.supplier_id
        LEFT JOIN purchase_items pi ON pi.id = p.purchase_item_id
        WHERE p.id = ${Number(w.productId)}`;
      const p = rows[0];
      if (!p) return "מוצר לא נמצא";
      queries.push(sql`
        INSERT INTO order_items (order_id, product_id, product_name_he, supplier_id, supplier_name, source,
                                 purchase_item_id, per_purchase_unit, supplier_price, unit_price, quantity)
        VALUES (${orderId}, ${p.id}, ${p.name_he}, ${p.supplier_id}, ${p.supplier_name}, ${p.source},
                ${p.purchase_item_id}, ${p.per_purchase_unit}, ${p.supplier_price}, ${p.price}, ${qty})`);
    }
  }
  for (const [sid, used] of Array.from(surplusUse.entries())) {
    const s = surplusById.get(sid);
    if (!s || used > s.remaining) return `נשארו רק ${s?.remaining ?? 0} יחידות מהעודף "${s?.name ?? ""}"`;
  }
  const remove = existing.map((l) => l.id as number).filter((id) => !keep.has(id));
  if (remove.length) queries.unshift(sql`DELETE FROM order_items WHERE id = ANY(${remove}) AND order_id = ${orderId}`);
  if (queries.length) await sql.transaction(queries);
  return null;
}

/** The round's status for an order, for "is it locked?" checks. */
export async function orderRoundStatus(orderId: number): Promise<{ roundId: number; status: string } | null> {
  const rows = await sql`SELECT r.id, r.status FROM orders o JOIN rounds r ON r.id = o.round_id WHERE o.id = ${orderId}`;
  return rows.length ? { roundId: rows[0].id as number, status: rows[0].status as string } : null;
}
