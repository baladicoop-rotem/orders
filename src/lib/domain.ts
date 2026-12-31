// Pure business rules from the spec, with no DB or framework imports, so
// `npm test` can run them directly under Node's type stripping (tests/). Keep
// this file free of non-erasable TypeScript (no enums, namespaces or
// parameter properties) and of imports.

const round2 = (n: number) => Math.round(n * 100) / 100;
// Purchase quantities are sums of qty / per_purchase_unit, so 30 eggs at 1/30
// can come out as 0.9999999. Compare with a small tolerance.
const EPS = 1e-9;

// ---------------------------------------------------------------- contacts

/** Digits only, with an international 972 prefix folded back to a local 0. */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("972") && digits.length >= 11) return "0" + digits.slice(3);
  return digits;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * An email shown to someone who only typed a phone number, e.g. on the
 * "we sent you a code" screen: enough to recognize it, not to read it.
 * "dana.levi@gmail.com" -> "da***@gmail.com".
 */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at < 1) return "***";
  const local = email.slice(0, at);
  return `${local.slice(0, Math.min(2, local.length - 1) || 1)}***${email.slice(at)}`;
}

// ---------------------------------------------------------------- surcharge

export type SurchargeRule = { threshold: number; low: number; high: number };

export const DEFAULT_SURCHARGE_RULE: SurchargeRule = { threshold: 60, low: 5, high: 10 };

/**
 * Duty surcharge (spec 4.5). Nothing on an empty order, for a duty
 * participant, or when an admin waived it. Otherwise `low` below the
 * threshold and `high` at or above it, judged on the items total before the
 * surcharge.
 */
export function computeSurcharge(
  itemsTotal: number,
  opts: { isParticipant: boolean; waived?: boolean },
  rule: SurchargeRule = DEFAULT_SURCHARGE_RULE,
): number {
  if (itemsTotal <= 0 || opts.isParticipant || opts.waived) return 0;
  return itemsTotal < rule.threshold ? rule.low : rule.high;
}

// ---------------------------------------------------------------- order totals

export type OrderLine = { unitPrice: number; quantity: number; suppliedQuantity?: number | null };

export type OrderTotals = {
  itemsTotal: number;
  surcharge: number;
  total: number;
  /** The same three figures for what was actually supplied. */
  suppliedItemsTotal: number;
  suppliedSurcharge: number;
  suppliedTotal: number;
  /** total - suppliedTotal: the shortage credit, including any surcharge drop. */
  shortageCredit: number;
};

/**
 * Totals for an order, and the shortage credit owed for items not supplied.
 * A null/undefined suppliedQuantity means supplied as ordered. Supplied
 * quantities above the ordered amount count as the ordered amount, so a
 * typo can't turn into an extra charge.
 */
export function orderTotals(
  lines: OrderLine[],
  opts: { isParticipant: boolean; waived?: boolean },
  rule: SurchargeRule = DEFAULT_SURCHARGE_RULE,
): OrderTotals {
  let itemsTotal = 0;
  let suppliedItemsTotal = 0;
  for (const l of lines) {
    itemsTotal += l.unitPrice * l.quantity;
    const supplied = l.suppliedQuantity == null ? l.quantity : Math.min(Math.max(l.suppliedQuantity, 0), l.quantity);
    suppliedItemsTotal += l.unitPrice * supplied;
  }
  itemsTotal = round2(itemsTotal);
  suppliedItemsTotal = round2(suppliedItemsTotal);
  const surcharge = computeSurcharge(itemsTotal, opts, rule);
  const suppliedSurcharge = computeSurcharge(suppliedItemsTotal, opts, rule);
  const total = round2(itemsTotal + surcharge);
  const suppliedTotal = round2(suppliedItemsTotal + suppliedSurcharge);
  return {
    itemsTotal,
    surcharge,
    total,
    suppliedItemsTotal,
    suppliedSurcharge,
    suppliedTotal,
    shortageCredit: round2(total - suppliedTotal),
  };
}

// ---------------------------------------------------------------- balance

/**
 * The last line of the confirmation email and the label (spec 6.1).
 * A debt (or zero) is shown as "לתשלום", a remaining credit as
 * "זכות מעודכנת". The amount is always non-negative.
 */
export function balanceLine(balanceAfterOrder: number): { label: "לתשלום" | "זכות מעודכנת"; amount: number } {
  const b = round2(balanceAfterOrder);
  return b > 0 ? { label: "זכות מעודכנת", amount: b } : { label: "לתשלום", amount: round2(-b) || 0 };
}

// ---------------------------------------------------------------- purchasing

export type PurchaseLine = {
  productId: number;
  quantity: number;
  /** null = the product is its own purchase unit. */
  purchaseItemId: number | null;
  perPurchaseUnit: number;
  unitPrice: number;
};

export type PurchaseItemInfo = { supplierPrice: number; wholeUnitsOnly: boolean };

export type PurchasePlanRow = {
  /** "item:<id>" for a purchase item, "product:<id>" for a self-purchased product. */
  key: string;
  purchaseItemId: number | null;
  /** Exact consumption in purchase units (e.g. 6.5 baskets). */
  consumption: number;
  /** What to buy: consumption rounded up when only whole units are sold. */
  purchased: number;
  cost: number;
  /** Leftover after rounding up, in sale units of the smallest linked product. */
  surplus: { productId: number; quantity: number } | null;
};

/**
 * Supplier purchase plan for a round (spec 4.11). Groups lines by purchase
 * item, rounds whole-unit items up, prices them at the supplier price, and
 * expresses the leftover in the smallest sale unit linked to the item: half
 * a basket becomes one "half basket", half a tray of 30 becomes 15 eggs.
 * A product with no purchase item is bought as-is at its sale price, so it
 * never leaves a surplus.
 */
export function purchasePlan(lines: PurchaseLine[], items: Map<number, PurchaseItemInfo>): PurchasePlanRow[] {
  const groups = new Map<string, PurchaseLine[]>();
  for (const l of lines) {
    if (l.quantity <= 0) continue;
    const key = l.purchaseItemId != null && items.has(l.purchaseItemId) ? `item:${l.purchaseItemId}` : `product:${l.productId}`;
    const g = groups.get(key);
    if (g) g.push(l);
    else groups.set(key, [l]);
  }

  const rows: PurchasePlanRow[] = [];
  for (const [key, group] of Array.from(groups.entries())) {
    if (key.startsWith("product:")) {
      const qty = group.reduce((s, l) => s + l.quantity, 0);
      rows.push({
        key,
        purchaseItemId: null,
        consumption: qty,
        purchased: qty,
        cost: round2(qty * group[0].unitPrice),
        surplus: null,
      });
      continue;
    }
    const purchaseItemId = group[0].purchaseItemId as number;
    const info = items.get(purchaseItemId) as PurchaseItemInfo;
    const consumption = group.reduce((s, l) => s + l.quantity / l.perPurchaseUnit, 0);
    const purchased = info.wholeUnitsOnly ? Math.ceil(consumption - EPS) : consumption;
    const leftover = purchased - consumption;
    let surplus: PurchasePlanRow["surplus"] = null;
    if (leftover > EPS) {
      // The smallest sale unit is the product with the largest per_purchase_unit.
      const smallest = group.reduce((a, b) => (b.perPurchaseUnit > a.perPurchaseUnit ? b : a));
      const qty = Math.round(leftover * smallest.perPurchaseUnit);
      if (qty > 0) surplus = { productId: smallest.productId, quantity: qty };
    }
    rows.push({
      key,
      purchaseItemId,
      consumption: Math.round(consumption * 1000) / 1000,
      purchased: Math.round(purchased * 1000) / 1000,
      cost: round2(purchased * info.supplierPrice),
      surplus,
    });
  }
  return rows;
}

// ---------------------------------------------------------------- schedule

/**
 * The weekly supplier for the next round: whichever weekly supplier was used
 * least recently. With the usual two suppliers this alternates. `history` is
 * past rounds' supplier ids, oldest first. Ties (including "never used") go
 * to the earlier supplier in `weeklySupplierIds`.
 */
export function nextWeeklySupplier(history: number[][], weeklySupplierIds: number[]): number | null {
  if (!weeklySupplierIds.length) return null;
  let best: number | null = null;
  let bestLastUse = Infinity;
  for (const id of weeklySupplierIds) {
    let lastUse = -1;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].includes(id)) {
        lastUse = i;
        break;
      }
    }
    if (lastUse < bestLastUse) {
      best = id;
      bestLastUse = lastUse;
    }
  }
  return best;
}

const parseDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
};
const formatDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 24 * 60 * 60 * 1000;

/** Whole days from `from` to `to` (both "YYYY-MM-DD"). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseDate(to) - parseDate(from)) / DAY);
}

/**
 * The closing date for a supplier with closing weekday `closeDow` (0 = Sunday)
 * for a pickup on `pickupDate`: the latest such weekday on or before the
 * pickup. A Thursday pickup with a Tuesday close closes two days earlier, a
 * Wednesday pickup closes the day before.
 */
export function closeDateFor(pickupDate: string, closeDow: number): string {
  const pickup = parseDate(pickupDate);
  const back = (new Date(pickup).getUTCDay() - closeDow + 7) % 7;
  return formatDate(pickup - back * DAY);
}

/** The date with weekday `dow` (0 = Sunday) in the same Sunday–Saturday week as `date`. */
export function sameWeekDay(date: string, dow: number): string {
  const t = parseDate(date);
  return formatDate(t + (dow - new Date(t).getUTCDay()) * DAY);
}

/** Weekly pickup dates from `start` (inclusive) for `weeks` weeks. */
export function weeklyDates(start: string, weeks: number): string[] {
  const s = parseDate(start);
  return Array.from({ length: weeks }, (_, i) => formatDate(s + i * 7 * DAY));
}

// ---------------------------------------------------------------- duty roster

/**
 * Whether a duty member may release their own slot (spec 4.5): only while at
 * least `releaseDays` remain until the shift. Closer than that, swaps go
 * through an admin.
 */
export function canSelfRelease(pickupDate: string, today: string, releaseDays: number): boolean {
  return daysBetween(today, pickupDate) >= releaseDays;
}

// ---------------------------------------------------------------- message templates

/**
 * Fills a message template (src/lib/messageTemplates.ts): each {name} is
 * replaced from `vars`. A line with a known placeholder that came out empty is
 * dropped, so optional details need no special syntax. Unknown {names} are
 * left as typed.
 */
export function fillTemplate(template: string, vars: Record<string, string | number | null | undefined>): string {
  const out: string[] = [];
  for (const line of template.replace(/\r\n/g, "\n").split("\n")) {
    let empty = false;
    const filled = line.replace(/\{([^{}\s]+)\}/g, (m, name: string) => {
      if (!(name in vars)) return m;
      const v = vars[name];
      const s = v === null || v === undefined ? "" : String(v).trim();
      if (!s) empty = true;
      return s;
    });
    if (!empty) out.push(filled);
  }
  return out.join("\n").replace(/^\n+|\n+$/g, "");
}
