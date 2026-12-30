// The coop's single cash wallet, passed between duty members (spec 4.12).
// Balance = SUM(wallet_entries.amount) + cash taken at distribution
// (customer_transactions 'payment' rows with into_wallet). Cash from
// customers is never copied into wallet_entries, so editing an intake
// changes the wallet with no second write.
//
// A duty member putting their own money in ('deposit') or getting it back
// ('repayment') also writes a linked customer_transactions row, so the money
// shows as credit on their account and is offset against their next orders
// if never repaid.
import { sql } from "./db";
import { dateKey } from "./types";
import { israelToday } from "./rounds";
import { getSupplierPlans } from "./purchasing";
import { WALLET_ENTRY_LABELS, formatPrice, type WalletEntryType } from "./format";

export { WALLET_ENTRY_LABELS };
export type { WalletEntryType };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Entry types each kind of actor may add by hand. Count is a separate action. */
export const ADMIN_ENTRY_TYPES: WalletEntryType[] = ["supplier_payment", "stock_purchase", "deposit", "repayment", "expense", "opening"];
export const DUTY_ENTRY_TYPES: WalletEntryType[] = ["supplier_payment", "stock_purchase", "deposit", "repayment"];

export async function walletBalance(): Promise<number> {
  const rows = await sql`
    SELECT (SELECT COALESCE(SUM(amount), 0) FROM wallet_entries)
         + (SELECT COALESCE(SUM(amount), 0) FROM customer_transactions WHERE type = 'payment' AND into_wallet) AS b`;
  return r2(Number(rows[0].b));
}

/** Money this customer put into the wallet and hasn't had back yet. */
export async function outstandingDeposit(customerId: number): Promise<number> {
  const rows = await sql`
    SELECT COALESCE(SUM(amount), 0) AS d FROM customer_transactions
    WHERE customer_id = ${customerId} AND type IN ('wallet_deposit', 'wallet_repayment')`;
  return r2(Number(rows[0].d));
}

/** Everyone with money in the wallet not yet repaid, for the repayment picker. */
export async function outstandingDeposits(): Promise<{ customerId: number; name: string; amount: number }[]> {
  const rows = await sql`
    SELECT c.id, c.name, SUM(t.amount) AS d
    FROM customer_transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.type IN ('wallet_deposit', 'wallet_repayment')
    GROUP BY c.id HAVING SUM(t.amount) > 0`;
  return rows
    .map((r) => ({ customerId: r.id as number, name: r.name as string, amount: r2(Number(r.d)) }))
    .sort((a, b) => a.name.localeCompare(b.name, "he"));
}

export type NewWalletEntry = {
  type: WalletEntryType;
  /** Always entered as a positive number; the sign comes from the type. */
  amount: number;
  roundId: number | null;
  supplierId?: number | null;
  customerId?: number | null;
  note?: string;
};

/** Validates and writes one entry. Returns an error message, or null. */
export async function addWalletEntry(e: NewWalletEntry, actor: string): Promise<string | null> {
  const amount = r2(Number(e.amount));
  if (!Number.isFinite(amount) || amount <= 0) return "יש להזין סכום חיובי";
  if (!(Object.keys(WALLET_ENTRY_LABELS) as string[]).includes(e.type) || e.type === "count_adjustment") return "סוג תנועה לא מוכר";
  const note = String(e.note || "").trim();
  const roundId = e.roundId ? Number(e.roundId) : null;
  if (roundId) {
    const r = await sql`SELECT status FROM rounds WHERE id = ${roundId}`;
    if (!r.length) return "הסבב לא נמצא";
    if (r[0].status === "locked") return "הסבב נעול. אפשר לרשום את התנועה בלי סבב.";
  }

  let supplierId = e.supplierId ? Number(e.supplierId) : null;
  if (e.type === "supplier_payment") {
    if (!roundId) return "תשלום לספק השבוע שייך לסבב";
    if (!supplierId) {
      const s = await sql`SELECT supplier_id FROM round_suppliers WHERE round_id = ${roundId} ORDER BY closes_at LIMIT 1`;
      supplierId = s[0]?.supplier_id ?? null;
    }
    if (!supplierId) return "לסבב אין ספק שבועי";
  }
  if (e.type === "stock_purchase" && !supplierId && !note) return "יש לבחור ספק או לכתוב הערה";
  if (e.type === "expense" && !note) return "בהוצאה חובה לכתוב הערה";

  const signed = ["deposit", "opening"].includes(e.type) ? amount : -amount;
  // A supplier payment is recorded even if the wallet looks short (the money
  // was really paid; the count will show the gap), but a repayment isn't.
  if (e.type === "repayment" && amount > (await walletBalance())) return "אין מספיק כסף בארנק להחזר הזה";

  if (e.type === "deposit" || e.type === "repayment") {
    const customerId = e.customerId ? Number(e.customerId) : null;
    if (!customerId) return "יש לבחור את מי שהוסיף/ה את הכסף";
    const c = await sql`SELECT id FROM customers WHERE id = ${customerId} AND merged_into_id IS NULL`;
    if (!c.length) return "הלקוח/ה לא נמצא/ה";
    if (e.type === "repayment" && amount > (await outstandingDeposit(customerId))) {
      return `אפשר להחזיר עד ${formatPrice(await outstandingDeposit(customerId))} — זה מה שהוסיף/ה ועוד לא הוחזר`;
    }
    const txType = e.type === "deposit" ? "wallet_deposit" : "wallet_repayment";
    await sql`
      WITH t AS (
        INSERT INTO customer_transactions (customer_id, round_id, type, amount, note, created_by)
        VALUES (${customerId}, ${roundId}, ${txType}, ${signed}, ${note}, ${actor}) RETURNING id
      )
      INSERT INTO wallet_entries (round_id, entry_type, amount, customer_id, customer_transaction_id, note, created_by)
      SELECT ${roundId}, ${e.type}, ${signed}, ${customerId}, t.id, ${note}, ${actor} FROM t`;
    return null;
  }

  await sql`
    INSERT INTO wallet_entries (round_id, entry_type, amount, supplier_id, note, created_by)
    VALUES (${roundId}, ${e.type}, ${signed}, ${supplierId}, ${note}, ${actor})`;
  return null;
}

/** Admin only. Removes the linked customer ledger row too. */
export async function deleteWalletEntry(id: number): Promise<string | null> {
  const rows = await sql`
    SELECT w.id, r.status FROM wallet_entries w LEFT JOIN rounds r ON r.id = w.round_id WHERE w.id = ${id}`;
  if (!rows.length) return "התנועה לא נמצאה";
  if (rows[0].status === "locked") return "הסבב נעול. מתקנים בתנועה הפוכה.";
  await sql`
    WITH w AS (DELETE FROM wallet_entries WHERE id = ${id} RETURNING customer_transaction_id)
    DELETE FROM customer_transactions WHERE id IN (SELECT customer_transaction_id FROM w)`;
  return null;
}

/**
 * End-of-distribution count: the host types what's actually in the wallet.
 * The difference from the expected balance is recorded as one entry (also
 * when it's zero, so it's visible that the count happened).
 */
export async function recordCount(
  roundId: number | null,
  counted: number,
  note: string,
  actor: string,
): Promise<{ error: string } | { diff: number }> {
  const c = r2(Number(counted));
  if (!Number.isFinite(c) || c < 0) return { error: "סכום לא תקין" };
  if (roundId) {
    const r = await sql`SELECT status FROM rounds WHERE id = ${roundId}`;
    if (!r.length) return { error: "הסבב לא נמצא" };
    if (r[0].status === "locked") return { error: "הסבב נעול" };
  }
  const expected = await walletBalance();
  const diff = r2(c - expected);
  const n = String(note || "").trim();
  if (diff !== 0 && !n) return { error: `יש פער של ${formatPrice(diff)} מול הצפוי (${formatPrice(expected)}). יש לכתוב הערה.` };
  const fullNote = `נספרו ${formatPrice(c)}, צפוי ${formatPrice(expected)}${n ? ` · ${n}` : ""}`;
  await sql`
    INSERT INTO wallet_entries (round_id, entry_type, amount, note, created_by)
    VALUES (${roundId}, 'count_adjustment', ${diff}, ${fullNote}, ${actor})`;
  return { diff };
}

export type WalletHolder = { customerId: number; name: string; phone: string; since: string } | null;

export async function currentHolder(): Promise<WalletHolder> {
  const rows = await sql`
    SELECT h.holder_customer_id, h.created_at, c.name, c.phone
    FROM wallet_handovers h JOIN customers c ON c.id = h.holder_customer_id
    ORDER BY h.created_at DESC, h.id DESC LIMIT 1`;
  const r = rows[0];
  if (!r) return null;
  return { customerId: r.holder_customer_id, name: r.name, phone: r.phone, since: new Date(r.created_at).toISOString() };
}

export async function recordHandover(holderCustomerId: number, roundId: number | null, actor: string): Promise<string | null> {
  const c = await sql`SELECT id FROM customers WHERE id = ${holderCustomerId} AND merged_into_id IS NULL`;
  if (!c.length) return "הלקוח/ה לא נמצא/ה";
  await sql`
    INSERT INTO wallet_handovers (holder_customer_id, round_id, recorded_by)
    VALUES (${holderCustomerId}, ${roundId}, ${actor})`;
  return null;
}

export type WalletHistoryRow = {
  key: string;
  id: number | null;
  roundId: number | null;
  pickupDate: string | null;
  createdAt: string;
  type: WalletEntryType | "customer_cash";
  amount: number;
  party: string;
  note: string;
  createdBy: string;
  locked: boolean;
};

/**
 * Wallet history, newest first. Cash from customers appears as one row per
 * round (summed from the intake), not per payment.
 */
export async function walletHistory(roundId?: number | null): Promise<WalletHistoryRow[]> {
  const all = roundId == null;
  const rid = roundId ?? 0;
  const [entries, cash, loose] = await Promise.all([
    sql`
      SELECT w.id, w.round_id, r.pickup_date, r.status, w.created_at, w.entry_type, w.amount, w.note, w.created_by,
             s.name AS supplier_name, c.name AS customer_name
      FROM wallet_entries w
      LEFT JOIN rounds r ON r.id = w.round_id
      LEFT JOIN suppliers s ON s.id = w.supplier_id
      LEFT JOIN customers c ON c.id = w.customer_id
      WHERE ${all} OR w.round_id = ${rid}`,
    sql`
      SELECT t.round_id, r.pickup_date, r.status, SUM(t.amount) AS amount, MAX(t.updated_at) AS at
      FROM customer_transactions t JOIN rounds r ON r.id = t.round_id
      WHERE t.type = 'payment' AND t.into_wallet AND (${all} OR t.round_id = ${rid})
      GROUP BY t.round_id, r.pickup_date, r.status`,
    // Cash payments recorded on a customer card, outside any round.
    all
      ? sql`
          SELECT t.id, t.amount, t.created_at, t.note, t.created_by, c.name
          FROM customer_transactions t JOIN customers c ON c.id = t.customer_id
          WHERE t.type = 'payment' AND t.into_wallet AND t.round_id IS NULL`
      : Promise.resolve([]),
  ]);
  const rows: WalletHistoryRow[] = [
    ...entries.map((w) => ({
      key: `w${w.id}`,
      id: w.id as number,
      roundId: (w.round_id as number) ?? null,
      pickupDate: w.pickup_date ? dateKey(w.pickup_date) : null,
      createdAt: new Date(w.created_at).toISOString(),
      type: w.entry_type as WalletEntryType,
      amount: Number(w.amount),
      party: (w.supplier_name as string) || (w.customer_name as string) || "",
      note: w.note as string,
      createdBy: w.created_by as string,
      locked: w.status === "locked",
    })),
    ...cash.map((c) => ({
      key: `c${c.round_id}`,
      id: null,
      roundId: c.round_id as number,
      pickupDate: dateKey(c.pickup_date),
      createdAt: new Date(c.at).toISOString(),
      type: "customer_cash" as const,
      amount: Number(c.amount),
      party: "",
      note: "סך התשלומים שנקלטו בחלוקה",
      createdBy: "",
      locked: c.status === "locked",
    })),
    ...loose.map((t) => ({
      key: `t${t.id}`,
      id: null,
      roundId: null,
      pickupDate: null,
      createdAt: new Date(t.created_at).toISOString(),
      type: "customer_cash" as const,
      amount: Number(t.amount),
      party: t.name as string,
      note: (t.note as string) || "תשלום שנרשם בכרטיס הלקוח",
      createdBy: t.created_by as string,
      locked: false,
    })),
  ];
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * What the next transporter needs to know (spec 4.12): what's in the wallet,
 * what they'll probably pay the supplier, and how much to add if it's short.
 * Before the round closes the estimate is the previous round's payment,
 * unless this round's orders already come to more.
 */
export async function nextTransportOutlook() {
  const today = israelToday();
  const next = await sql`
    SELECT r.id, r.pickup_date, r.status,
           (SELECT c.name FROM duty_slots s JOIN customers c ON c.id = s.customer_id
            WHERE s.round_id = r.id AND s.kind = 'transport') AS transporter
    FROM rounds r WHERE r.pickup_date >= ${today}::date AND r.status <> 'locked'
    ORDER BY r.pickup_date LIMIT 1`;
  const balance = await walletBalance();
  if (!next.length) return { balance, round: null };
  const n = next[0];
  const pickupDate = dateKey(n.pickup_date);
  const paidAlready = await sql`
    SELECT COALESCE(-SUM(amount), 0) AS p FROM wallet_entries WHERE round_id = ${n.id} AND entry_type = 'supplier_payment'`;
  const sofar = r2((await getSupplierPlans(n.id)).reduce((t, p) => t + p.cost, 0));
  let expected = sofar;
  let basis: "orders" | "previous" = "orders";
  if (n.status === "open" || n.status === "draft") {
    const prev = await sql`SELECT id FROM rounds WHERE pickup_date < ${pickupDate}::date ORDER BY pickup_date DESC LIMIT 1`;
    if (prev.length) {
      const prevCost = r2((await getSupplierPlans(prev[0].id)).reduce((t, p) => t + p.cost, 0));
      if (prevCost > sofar) {
        expected = prevCost;
        basis = "previous";
      }
    }
  }
  const paid = Number(paidAlready[0].p);
  const stillToPay = Math.max(0, r2(expected - paid));
  return {
    balance,
    round: {
      id: n.id as number,
      pickupDate,
      status: n.status as string,
      transporter: (n.transporter as string) || "",
      expected,
      basis,
      sofar,
      paid,
      need: Math.max(0, r2(stillToPay - balance)),
    },
  };
}

/** The week's supplier payment for a round: plan cost, recorded so far, still due. */
export async function roundSupplierDue(roundId: number) {
  const [plans, paid, sup] = await Promise.all([
    getSupplierPlans(roundId),
    sql`SELECT COALESCE(-SUM(amount), 0) AS p FROM wallet_entries WHERE round_id = ${roundId} AND entry_type = 'supplier_payment'`,
    sql`SELECT s.name FROM round_suppliers rs JOIN suppliers s ON s.id = rs.supplier_id WHERE rs.round_id = ${roundId} ORDER BY rs.closes_at`,
  ]);
  const cost = r2(plans.reduce((t, p) => t + p.cost, 0));
  const p = r2(Number(paid[0].p));
  return { cost, paid: p, due: Math.max(0, r2(cost - p)), supplierName: sup.map((s) => s.name as string).join(" / ") };
}

/** Suppliers for the stock-purchase picker, Hebrew order. */
export async function walletSuppliers() {
  const rows = await sql`SELECT id, name FROM suppliers WHERE is_active`;
  return rows
    .map((r) => ({ id: r.id as number, name: r.name as string }))
    .sort((a, b) => a.name.localeCompare(b.name, "he"));
}
