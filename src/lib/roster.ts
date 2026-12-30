// Duty roster (spec 4.5). A period ("סידור", ~10 weeks) lays out its weeks
// ahead of time: each week is a weekly round (created as a draft if it
// doesn't exist yet, with the supplier alternating) with two slots,
// 'transport' and 'host'. Admins assign anyone; once a period is published,
// any active customer may sign up for a free slot from "החשבון שלי", and
// release their own slot until settings.duty_release_days before it.
import { createHmac, timingSafeEqual } from "crypto";
import { sql, getSetting } from "./db";
import { dateKey } from "./types";
import { createRound, draftForDate, israelToday } from "./rounds";
import { canSelfRelease, weeklyDates } from "./domain";

export type SlotKind = "transport" | "host";
export const SLOT_LABELS: Record<SlotKind, string> = { transport: "מוביל/ה", host: "מארח/ת" };
export const ROLE_LABELS: Record<string, string> = {
  transport: "הובלה",
  host: "חלוקה / אירוח",
  backup_transport: "גיבוי הובלה",
  special_transport: "הובלות מיוחדות",
  one_time_host: "אירוח חד-פעמי",
};
const ROLES_FOR: Record<SlotKind, string[]> = {
  transport: ["transport", "backup_transport", "special_transport"],
  host: ["host", "one_time_host"],
};

export type BoardSlot = {
  id: number;
  kind: SlotKind;
  customerId: number | null;
  name: string;
  phone: string;
  email: string;
  partnerId: number | null;
  partnerName: string;
  isTentative: boolean;
  assignedBy: "self" | "admin";
  confirmedAt: string | null;
  note: string;
};
export type BoardWeek = {
  roundId: number;
  pickupDate: string;
  status: string;
  suppliers: { id: number; name: string; altName: string }[];
  weekNote: string;
  slots: Record<SlotKind, BoardSlot | null>;
};
export type Period = { id: number; name: string; startsOn: string; endsOn: string; status: string; publishedAt: string | null };

/** Periods whose last week is over are marked 'ended' lazily. */
async function refreshPeriodStatuses() {
  await sql`UPDATE duty_periods SET status = 'ended' WHERE status = 'published' AND ends_on < ${israelToday()}::date`;
}

const toPeriod = (p: Record<string, unknown>): Period => ({
  id: p.id as number,
  name: p.name as string,
  startsOn: dateKey(p.starts_on),
  endsOn: dateKey(p.ends_on),
  status: p.status as string,
  publishedAt: p.published_at ? new Date(p.published_at as string).toISOString() : null,
});

export async function listPeriods(): Promise<(Period & { filled: number; total: number })[]> {
  await refreshPeriodStatuses();
  const rows = await sql`
    SELECT p.*, COUNT(s.id)::int AS total, COUNT(s.customer_id)::int AS filled
    FROM duty_periods p
    LEFT JOIN rounds r ON r.duty_period_id = p.id
    LEFT JOIN duty_slots s ON s.round_id = r.id
    GROUP BY p.id ORDER BY p.starts_on DESC`;
  return rows.map((p) => ({ ...toPeriod(p), filled: p.filled as number, total: p.total as number }));
}

export async function getPeriod(id: number): Promise<Period | null> {
  await refreshPeriodStatuses();
  const rows = await sql`SELECT * FROM duty_periods WHERE id = ${id}`;
  return rows.length ? toPeriod(rows[0]) : null;
}

/** Defaults for the create form: the week after the last period (or the next round). */
export async function suggestPeriod() {
  const [last, count, nextRound] = await Promise.all([
    sql`SELECT ends_on FROM duty_periods ORDER BY ends_on DESC LIMIT 1`,
    sql`SELECT COUNT(*)::int AS n FROM duty_periods`,
    sql`SELECT pickup_date FROM rounds WHERE pickup_date >= ${israelToday()}::date ORDER BY pickup_date LIMIT 1`,
  ]);
  let start = "";
  if (last.length) start = weeklyDates(dateKey(last[0].ends_on), 2)[1];
  else if (nextRound.length) start = dateKey(nextRound[0].pickup_date);
  return { name: `סידור ${count[0].n + 1}`, startsOn: start, weeks: 10 };
}

/**
 * Creates a period of `weeks` weekly pickups from `startsOn`. Existing rounds
 * on those dates join it; missing ones are created as drafts. Refused if a
 * week already belongs to another period.
 */
export async function createPeriod(name: string, startsOn: string, weeks: number): Promise<{ id: number } | { error: string }> {
  if (!name.trim()) return { error: "יש לתת שם לסידור" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) return { error: "תאריך התחלה לא תקין" };
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 26) return { error: "מספר שבועות בין 1 ל-26" };
  const dates = weeklyDates(startsOn, weeks);
  const taken = await sql`
    SELECT r.pickup_date, p.name FROM rounds r JOIN duty_periods p ON p.id = r.duty_period_id
    WHERE r.pickup_date = ANY(${dates}::date[])`;
  if (taken.length) return { error: `השבוע של ${dateKey(taken[0].pickup_date)} כבר שייך ל"${taken[0].name}"` };

  const p = await sql`
    INSERT INTO duty_periods (name, starts_on, ends_on) VALUES (${name.trim()}, ${dates[0]}, ${dates[dates.length - 1]})
    RETURNING id`;
  const periodId = p[0].id as number;
  // Sequential: each new draft's supplier alternates from the weeks before it.
  for (const date of dates) {
    const existing = await sql`SELECT id FROM rounds WHERE pickup_date = ${date}::date`;
    const roundId = existing.length ? (existing[0].id as number) : await createRound(await draftForDate(date));
    await sql.transaction([
      sql`UPDATE rounds SET duty_period_id = ${periodId} WHERE id = ${roundId}`,
      sql`INSERT INTO duty_slots (round_id, kind) VALUES (${roundId}, 'transport'), (${roundId}, 'host')
          ON CONFLICT (round_id, kind) DO NOTHING`,
    ]);
  }
  return { id: periodId };
}

export async function getBoard(periodId: number): Promise<BoardWeek[]> {
  const [rounds, sups, slots] = await Promise.all([
    sql`SELECT id, pickup_date, status, week_note FROM rounds WHERE duty_period_id = ${periodId} ORDER BY pickup_date`,
    sql`
      SELECT rs.round_id, s.id, s.name, s.alt_name FROM round_suppliers rs JOIN suppliers s ON s.id = rs.supplier_id
      JOIN rounds r ON r.id = rs.round_id WHERE r.duty_period_id = ${periodId} ORDER BY rs.closes_at`,
    sql`
      SELECT s.*, c.name, c.phone, c.email, p.name AS partner_name
      FROM duty_slots s JOIN rounds r ON r.id = s.round_id
      LEFT JOIN customers c ON c.id = s.customer_id
      LEFT JOIN customers p ON p.id = s.partner_customer_id
      WHERE r.duty_period_id = ${periodId}`,
  ]);
  return rounds.map((r) => {
    const mine = slots.filter((s) => s.round_id === r.id);
    const slot = (kind: SlotKind): BoardSlot | null => {
      const s = mine.find((x) => x.kind === kind);
      if (!s) return null;
      return {
        id: s.id,
        kind,
        customerId: s.customer_id ?? null,
        name: s.name ?? "",
        phone: s.phone ?? "",
        email: s.email ?? "",
        partnerId: s.partner_customer_id ?? null,
        partnerName: s.partner_name ?? "",
        isTentative: s.is_tentative,
        assignedBy: s.assigned_by,
        confirmedAt: s.confirmed_at ? new Date(s.confirmed_at).toISOString() : null,
        note: s.note,
      };
    };
    return {
      roundId: r.id,
      pickupDate: dateKey(r.pickup_date),
      status: r.status,
      suppliers: sups.filter((s) => s.round_id === r.id).map((s) => ({ id: s.id, name: s.name, altName: s.alt_name })),
      weekNote: r.week_note,
      slots: { transport: slot("transport"), host: slot("host") },
    };
  });
}

async function logEvent(slotId: number, event: string, customerId: number | null, actor: string) {
  await sql`INSERT INTO duty_slot_events (slot_id, event, customer_id, actor) VALUES (${slotId}, ${event}, ${customerId}, ${actor})`;
}

/** Admin: set (or clear, with customerId null) a slot. */
export async function assignSlot(
  slotId: number,
  v: { customerId: number | null; partnerCustomerId: number | null; isTentative: boolean; note: string },
  actor: string,
): Promise<string | null> {
  const rows = await sql`SELECT s.customer_id, r.status FROM duty_slots s JOIN rounds r ON r.id = s.round_id WHERE s.id = ${slotId}`;
  if (!rows.length) return "המשבצת לא נמצאה";
  const before = rows[0].customer_id as number | null;
  const customerId = v.customerId ? Number(v.customerId) : null;
  const partner = customerId && v.partnerCustomerId ? Number(v.partnerCustomerId) : null;
  if (partner && partner === customerId) return "האדם הנוסף זהה לתורן/ית";
  const ids = [customerId, partner].filter((x): x is number => Boolean(x));
  if (ids.length) {
    const live = await sql`SELECT id FROM customers WHERE id = ANY(${ids}::int[]) AND merged_into_id IS NULL`;
    if (live.length !== ids.length) return "הלקוח/ה לא נמצא/ה (או אוחד/ה לכרטיס אחר)";
  }
  const changed = before !== customerId;
  await sql`
    UPDATE duty_slots SET customer_id = ${customerId}, partner_customer_id = ${partner},
      is_tentative = ${Boolean(v.isTentative) && Boolean(customerId)}, note = ${String(v.note || "").trim()},
      assigned_by = CASE WHEN ${changed} THEN 'admin' ELSE assigned_by END,
      confirmed_at = CASE WHEN ${changed} THEN NULL ELSE confirmed_at END,
      reminded_publish_at = CASE WHEN ${changed} THEN NULL ELSE reminded_publish_at END,
      reminded_early_at = CASE WHEN ${changed} THEN NULL ELSE reminded_early_at END,
      reminded_confirm_at = CASE WHEN ${changed} THEN NULL ELSE reminded_confirm_at END,
      reminded_details_at = CASE WHEN ${changed} THEN NULL ELSE reminded_details_at END
    WHERE id = ${slotId}`;
  if (changed) {
    if (before) await logEvent(slotId, "unassigned", before, actor);
    if (customerId) await logEvent(slotId, "assigned", customerId, actor);
  }
  return null;
}

type SlotRow = { id: number; kind: SlotKind; customer_id: number | null; pickup_date: unknown; period_status: string | null };

async function slotRow(slotId: number): Promise<SlotRow | null> {
  const rows = await sql`
    SELECT s.id, s.kind, s.customer_id, r.pickup_date, p.status AS period_status
    FROM duty_slots s JOIN rounds r ON r.id = s.round_id LEFT JOIN duty_periods p ON p.id = r.duty_period_id
    WHERE s.id = ${slotId}`;
  return (rows[0] as SlotRow) ?? null;
}

/** A customer takes a free slot of a published period. */
export async function signUp(slotId: number, customerId: number): Promise<string | null> {
  const s = await slotRow(slotId);
  if (!s) return "המשבצת לא נמצאה";
  if (s.period_status !== "published") return "הסידור הזה עוד לא פתוח להרשמה";
  if (dateKey(s.pickup_date) < israelToday()) return "התורנות הזאת כבר עברה";
  const c = await sql`SELECT status FROM customers WHERE id = ${customerId} AND merged_into_id IS NULL`;
  if (!c.length || c[0].status !== "active") return "ההרשמה פתוחה ללקוחות פעילים";
  // Atomic: only if still free.
  const done = await sql`
    UPDATE duty_slots SET customer_id = ${customerId}, assigned_by = 'self', is_tentative = FALSE, confirmed_at = NULL,
      reminded_publish_at = NOW(), reminded_early_at = NULL, reminded_confirm_at = NULL, reminded_details_at = NULL
    WHERE id = ${slotId} AND customer_id IS NULL RETURNING id`;
  if (!done.length) return "מישהו כבר נרשם למשבצת הזאת";
  await logEvent(slotId, "signed_up", customerId, `customer:${customerId}`);
  return null;
}

export async function releaseDays(): Promise<number> {
  const v = Number(await getSetting("duty_release_days"));
  return Number.isFinite(v) && v >= 0 ? v : 30;
}

/** The holder gives up their own slot, if it's far enough ahead. Returns the slot for the admin alert. */
export async function release(slotId: number, customerId: number): Promise<{ error: string } | { pickupDate: string; kind: SlotKind }> {
  const s = await slotRow(slotId);
  if (!s || s.customer_id !== customerId) return { error: "המשבצת לא שלך" };
  const pickupDate = dateKey(s.pickup_date);
  if (!canSelfRelease(pickupDate, israelToday(), await releaseDays())) {
    return { error: "פחות מחודש לפני התורנות — החלפה דרך מנהל" };
  }
  const done = await sql`
    UPDATE duty_slots SET customer_id = NULL, partner_customer_id = NULL, is_tentative = FALSE, confirmed_at = NULL,
      reminded_publish_at = NULL, reminded_early_at = NULL, reminded_confirm_at = NULL, reminded_details_at = NULL
    WHERE id = ${slotId} AND customer_id = ${customerId} RETURNING id`;
  if (!done.length) return { error: "המשבצת לא שלך" };
  await logEvent(slotId, "released", customerId, `customer:${customerId}`);
  return { pickupDate, kind: s.kind };
}

export async function confirmSlot(slotId: number, customerId: number): Promise<boolean> {
  const done = await sql`
    UPDATE duty_slots SET confirmed_at = COALESCE(confirmed_at, NOW())
    WHERE id = ${slotId} AND (customer_id = ${customerId} OR partner_customer_id = ${customerId}) RETURNING id`;
  if (done.length) await logEvent(slotId, "confirmed", customerId, `customer:${customerId}`);
  return done.length > 0;
}

// Signed link for the Saturday-night confirmation email: no sign-in needed.
function secret() {
  const s = process.env.SESSION_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not set");
  return "dev-only-account-secret";
}
export function confirmToken(slotId: number, customerId: number): string {
  return createHmac("sha256", secret()).update(`duty-confirm:${slotId}:${customerId}`).digest("base64url");
}
export function checkConfirmToken(slotId: number, customerId: number, token: string): boolean {
  const a = Buffer.from(confirmToken(slotId, customerId));
  const b = Buffer.from(String(token || ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

export type Candidate = {
  customerId: number;
  name: string;
  phone: string;
  roles: string[];
  roleMatch: boolean;
  supplierOk: boolean;
  availability: string;
  desiredFrequency: string;
  rosterStatus: string;
  lastAssigned: string | null;
  countInPeriod: number;
};

/**
 * The assignment helper (spec 4.5): roster members by role fit, whether they
 * transport from this week's supplier, availability notes, when they last had
 * a shift and how many they have in this period. Best fits first, then whoever
 * waited longest.
 */
export async function candidates(slotId: number): Promise<Candidate[]> {
  const s = await sql`
    SELECT s.kind, s.round_id, r.pickup_date, r.duty_period_id,
           COALESCE(array_agg(rs.supplier_id) FILTER (WHERE rs.supplier_id IS NOT NULL), '{}') AS supplier_ids
    FROM duty_slots s JOIN rounds r ON r.id = s.round_id LEFT JOIN round_suppliers rs ON rs.round_id = r.id
    WHERE s.id = ${slotId} GROUP BY s.id, r.id`;
  if (!s.length) return [];
  const slot = s[0];
  const kind = slot.kind as SlotKind;
  const weekSuppliers = (slot.supplier_ids as number[]).map(Number);
  const rows = await sql`
    SELECT c.id, c.name, c.phone, d.roles, d.supplier_ids, d.availability_notes, d.desired_frequency, d.roster_status,
           (SELECT MAX(r.pickup_date) FROM duty_slots x JOIN rounds r ON r.id = x.round_id
            WHERE (x.customer_id = c.id OR x.partner_customer_id = c.id) AND r.pickup_date <= ${dateKey(slot.pickup_date)}::date) AS last_assigned,
           (SELECT COUNT(*)::int FROM duty_slots x JOIN rounds r ON r.id = x.round_id
            WHERE x.customer_id = c.id AND r.duty_period_id IS NOT DISTINCT FROM ${slot.duty_period_id}::int) AS in_period
    FROM duty_profiles d JOIN customers c ON c.id = d.customer_id
    WHERE c.merged_into_id IS NULL AND c.status = 'active' AND d.roster_status <> 'out'`;
  const list = rows.map((r) => {
    const roles = (r.roles as string[]) || [];
    const sids = ((r.supplier_ids as number[]) || []).map(Number);
    return {
      customerId: r.id as number,
      name: r.name as string,
      phone: r.phone as string,
      roles,
      roleMatch: roles.some((x) => ROLES_FOR[kind].includes(x)),
      supplierOk: kind !== "transport" || !sids.length || weekSuppliers.some((w) => sids.includes(w)),
      availability: r.availability_notes as string,
      desiredFrequency: r.desired_frequency as string,
      rosterStatus: r.roster_status as string,
      lastAssigned: r.last_assigned ? dateKey(r.last_assigned) : null,
      countInPeriod: r.in_period as number,
    };
  });
  const score = (c: Candidate) => (c.roleMatch ? 0 : 2) + (c.supplierOk ? 0 : 4) + (c.rosterStatus === "active" ? 0 : 1);
  return list.sort(
    (a, b) =>
      score(a) - score(b) ||
      a.countInPeriod - b.countInPeriod ||
      (a.lastAssigned ?? "").localeCompare(b.lastAssigned ?? "") ||
      a.name.localeCompare(b.name, "he"),
  );
}

export type MySlot = {
  id: number;
  kind: SlotKind;
  roundId: number;
  pickupDate: string;
  suppliers: string;
  isPartner: boolean;
  partnerName: string;
  isTentative: boolean;
  confirmedAt: string | null;
  canRelease: boolean;
};

/** "התורנויות שלי": upcoming slots this customer holds or partners. */
export async function mySlots(customerId: number): Promise<MySlot[]> {
  const today = israelToday();
  const days = await releaseDays();
  const rows = await sql`
    SELECT s.id, s.kind, s.round_id, r.pickup_date, s.customer_id, s.is_tentative, s.confirmed_at,
           CASE WHEN s.customer_id = ${customerId} THEN p.name ELSE c.name END AS other_name,
           COALESCE((SELECT string_agg(su.name, ' / ') FROM round_suppliers rs JOIN suppliers su ON su.id = rs.supplier_id
                     WHERE rs.round_id = r.id), '') AS suppliers
    FROM duty_slots s JOIN rounds r ON r.id = s.round_id
    LEFT JOIN customers p ON p.id = s.partner_customer_id
    LEFT JOIN customers c ON c.id = s.customer_id
    WHERE (s.customer_id = ${customerId} OR s.partner_customer_id = ${customerId}) AND r.pickup_date >= ${today}::date
    ORDER BY r.pickup_date, s.kind`;
  return rows.map((r) => {
    const pickupDate = dateKey(r.pickup_date);
    const isPartner = r.customer_id !== customerId;
    return {
      id: r.id,
      kind: r.kind,
      roundId: r.round_id,
      pickupDate,
      suppliers: r.suppliers,
      isPartner,
      partnerName: r.other_name ?? "",
      isTentative: r.is_tentative,
      confirmedAt: r.confirmed_at ? new Date(r.confirmed_at).toISOString() : null,
      canRelease: !isPartner && canSelfRelease(pickupDate, today, days),
    };
  });
}

/** Published periods' upcoming weeks, for the sign-up board in "החשבון שלי". */
export async function openBoard(): Promise<{ period: Period; weeks: BoardWeek[] }[]> {
  await refreshPeriodStatuses();
  const periods = await sql`
    SELECT * FROM duty_periods WHERE status = 'published' AND ends_on >= ${israelToday()}::date ORDER BY starts_on`;
  const today = israelToday();
  const out = [];
  for (const p of periods) {
    // Names only: other members' phones and emails stay with the admins.
    const weeks = (await getBoard(p.id))
      .filter((w) => w.pickupDate >= today)
      .map((w) => ({
        ...w,
        slots: {
          transport: w.slots.transport && { ...w.slots.transport, phone: "", email: "" },
          host: w.slots.host && { ...w.slots.host, phone: "", email: "" },
        },
      }));
    out.push({ period: toPeriod(p), weeks });
  }
  return out;
}
