// Server-side reads for the storefront and "החשבון שלי": the open round, its
// catalog, and customers. Writes to orders live in src/lib/orders.ts.
import { sql, getSetting } from "./db";
import { dateKey } from "./types";
import { refreshRoundStatuses } from "./rounds";
import { normalizeEmail, normalizePhone, type SurchargeRule, DEFAULT_SURCHARGE_RULE } from "./domain";

// ---------------------------------------------------------------- types
// Plain JSON-safe shapes, so pages can pass them straight to client components.

export type RoundSupplier = {
  id: number;
  name: string;
  altName: string;
  /** ISO timestamp. */
  closesAt: string;
  isClosed: boolean;
};

export type OpenRound = {
  id: number;
  /** "YYYY-MM-DD" */
  pickupDate: string;
  pickupHours: string;
  weekNote: string;
  suppliers: RoundSupplier[];
  /** The latest supplier closing time: stock products are orderable until then. */
  closesAt: string;
  /** False once every round supplier has closed (the round may still say 'open' until the cron runs). */
  isOrderable: boolean;
};

export type ShopCategory = { id: number; name: string; description: string; imageUrl: string | null };

export type ShopProduct = {
  id: number;
  name: string;
  description: string;
  price: number;
  categoryId: number | null;
  imageUrl: string | null;
  supplierId: number | null;
};

export type ShopSurplus = {
  id: number;
  productId: number;
  name: string;
  description: string;
  price: number;
  imageUrl: string | null;
  remaining: number;
  note: string;
};

export type Customer = {
  id: number;
  name: string;
  phone: string;
  email: string;
  isDutyParticipant: boolean;
  status: string;
};

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

// ---------------------------------------------------------------- round

/** The round customers order into now: the earliest round with status 'open'. */
export async function getOpenRound(): Promise<OpenRound | null> {
  await refreshRoundStatuses();
  const rounds = await sql`
    SELECT id, pickup_date, pickup_hours, week_note FROM rounds
    WHERE status = 'open' ORDER BY pickup_date LIMIT 1`;
  const r = rounds[0];
  if (!r) return null;
  const sup = await sql`
    SELECT s.id, s.name, s.alt_name, rs.closes_at, rs.closes_at <= NOW() AS is_closed
    FROM round_suppliers rs JOIN suppliers s ON s.id = rs.supplier_id
    WHERE rs.round_id = ${r.id}
    ORDER BY rs.closes_at, s.sort_order`;
  const suppliers: RoundSupplier[] = sup.map((s) => ({
    id: s.id as number,
    name: s.name as string,
    altName: s.alt_name as string,
    closesAt: iso(s.closes_at),
    isClosed: Boolean(s.is_closed),
  }));
  return {
    id: r.id as number,
    pickupDate: dateKey(r.pickup_date),
    pickupHours: r.pickup_hours as string,
    weekNote: r.week_note as string,
    suppliers,
    closesAt: suppliers.length ? suppliers[suppliers.length - 1].closesAt : "",
    isOrderable: suppliers.some((s) => !s.isClosed),
  };
}

/** Ids of the round's weekly suppliers that still take orders. */
export function openSupplierIds(round: OpenRound): number[] {
  return round.suppliers.filter((s) => !s.isClosed).map((s) => s.id);
}

// ---------------------------------------------------------------- catalog

export async function getCatalog(round: OpenRound, excludeOrderId = 0) {
  const openIds = openSupplierIds(round);
  const [cats, prods, surplus] = await Promise.all([
    sql`SELECT id, name_he, description, image_url FROM categories WHERE is_active = TRUE ORDER BY sort_order, id`,
    sql`
      SELECT id, name_he, description, price, category_id, image_url, supplier_id FROM products
      WHERE is_available = TRUE
        AND (source = 'stock' OR (source = 'weekly_supplier' AND supplier_id = ANY(${openIds})))
      ORDER BY sort_order, id`,
    getSurplus(excludeOrderId),
  ]);
  const categories: ShopCategory[] = cats.map((c) => ({
    id: c.id as number,
    name: c.name_he as string,
    description: c.description as string,
    imageUrl: (c.image_url as string) || null,
  }));
  const products: ShopProduct[] = prods.map((p) => ({
    id: p.id as number,
    name: p.name_he as string,
    description: p.description as string,
    price: Number(p.price),
    categoryId: (p.category_id as number) ?? null,
    imageUrl: (p.image_url as string) || null,
    supplierId: (p.supplier_id as number) ?? null,
  }));
  return { categories, products, surplus };
}

/**
 * Surplus items still for sale (spec 4.11). Remaining = quantity - donated -
 * already sold. Lines of `excludeOrderId` don't count as sold, so a customer
 * editing their order can keep the surplus they already bought.
 */
export async function getSurplus(excludeOrderId = 0): Promise<ShopSurplus[]> {
  const rows = await sql`
    SELECT s.id, s.product_id, s.note, p.name_he, p.description, p.price, p.image_url,
           s.quantity - s.quantity_donated - COALESCE((
             SELECT SUM(oi.quantity) FROM order_items oi
             WHERE oi.surplus_item_id = s.id AND oi.order_id <> ${excludeOrderId}
           ), 0) AS remaining
    FROM surplus_items s JOIN products p ON p.id = s.product_id
    WHERE s.show_in_shop = TRUE
    ORDER BY s.created_at, s.id`;
  return rows
    .map((s) => ({
      id: s.id as number,
      productId: s.product_id as number,
      name: s.name_he as string,
      description: s.description as string,
      price: Number(s.price),
      imageUrl: (s.image_url as string) || null,
      remaining: Number(s.remaining),
      note: s.note as string,
    }))
    .filter((s) => s.remaining > 0);
}

// ---------------------------------------------------------------- customers

async function resolveMerged(ids: number[]): Promise<number | null> {
  // Follow merged_into_id to the surviving customer (a few hops at most).
  for (let id of ids) {
    for (let hop = 0; hop < 5; hop++) {
      const rows = await sql`SELECT merged_into_id FROM customers WHERE id = ${id}`;
      if (!rows.length) break;
      const next = rows[0].merged_into_id as number | null;
      if (next == null) return id;
      id = next;
    }
  }
  return null;
}

/** A customer by any of their phones, ignoring formatting. */
export async function findCustomerIdByPhone(phone: string): Promise<number | null> {
  const digits = normalizePhone(phone);
  if (digits.length < 9) return null;
  const rows = await sql`
    SELECT id, merged_into_id IS NULL AS live FROM customers WHERE phone_digits = ${digits}
    UNION ALL
    SELECT customer_id, TRUE FROM customer_contacts WHERE kind = 'phone' AND value_key = ${digits}`;
  const ordered = [...rows].sort((a, b) => Number(b.live) - Number(a.live));
  return resolveMerged(ordered.map((r) => r.id as number));
}

/**
 * Customers with this email (primary or extra). A household can share one
 * email across several customers, so this can return more than one id.
 */
export async function findCustomerIdsByEmail(email: string): Promise<number[]> {
  const key = normalizeEmail(email);
  if (!key.includes("@")) return [];
  const rows = await sql`
    SELECT id FROM customers WHERE lower(email) = ${key}
    UNION
    SELECT customer_id FROM customer_contacts WHERE kind = 'email' AND value_key = ${key}`;
  const ids = new Set<number>();
  for (const r of rows) {
    const id = await resolveMerged([r.id as number]);
    if (id) ids.add(id);
  }
  return Array.from(ids);
}

export async function getCustomer(id: number): Promise<Customer | null> {
  const rows = await sql`
    SELECT id, name, phone, email, is_duty_participant, status FROM customers
    WHERE id = ${id} AND merged_into_id IS NULL`;
  const c = rows[0];
  if (!c) return null;
  return {
    id: c.id as number,
    name: c.name as string,
    phone: c.phone as string,
    email: c.email as string,
    isDutyParticipant: Boolean(c.is_duty_participant),
    status: c.status as string,
  };
}

/** Balance = SUM of the customer's ledger. + credit, - debt. */
export async function getBalance(customerId: number): Promise<number> {
  const rows = await sql`SELECT COALESCE(SUM(amount), 0) AS b FROM customer_transactions WHERE customer_id = ${customerId}`;
  return Number(rows[0].b);
}

export async function getSurchargeRule(): Promise<SurchargeRule> {
  const [threshold, low, high] = await Promise.all([
    getSetting("surcharge_threshold"),
    getSetting("surcharge_low"),
    getSetting("surcharge_high"),
  ]);
  const num = (v: string, d: number) => (v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    threshold: num(threshold, DEFAULT_SURCHARGE_RULE.threshold),
    low: num(low, DEFAULT_SURCHARGE_RULE.low),
    high: num(high, DEFAULT_SURCHARGE_RULE.high),
  };
}
