// Weekly rounds (spec 4.1): defaults for a new round, and the status
// transitions that follow the clock.
//
// Transitions are applied lazily by refreshRoundStatuses(), which the
// storefront and the admin pages call before reading rounds, so opening and
// closing are exact to the minute without needing a frequent cron (Vercel's
// Hobby plan runs crons at most daily):
//   draft  -> open      once opens_at has passed (NULL opens_at = never
//                       automatically: that's the admin's "skip this week")
//   open   -> closed    once every round supplier's closes_at has passed
//   open/closed -> collected  once the pickup date is over (Israel date)
// 'locked' is only ever set by an admin ("הסבב עודכן"). Manual changes win
// because nothing moves a round backwards: an admin who closes a round
// early leaves it 'closed', and reopening it is the admin's explicit action.
import { randomBytes } from "crypto";
import { sql, getSetting } from "./db";
import { closeDateFor, nextWeeklySupplier, sameWeekDay, weeklyDates } from "./domain";
import { dateKey } from "./types";

export async function refreshRoundStatuses() {
  await sql.transaction([
    sql`UPDATE rounds SET status = 'open'
        WHERE status = 'draft' AND opens_at IS NOT NULL AND opens_at <= NOW()`,
    sql`UPDATE rounds r SET status = 'closed'
        WHERE r.status = 'open'
          AND EXISTS (SELECT 1 FROM round_suppliers rs WHERE rs.round_id = r.id)
          AND NOT EXISTS (SELECT 1 FROM round_suppliers rs WHERE rs.round_id = r.id AND rs.closes_at > NOW())`,
    sql`UPDATE rounds SET status = 'collected'
        WHERE status IN ('open', 'closed') AND pickup_date < (NOW() AT TIME ZONE 'Asia/Jerusalem')::date`,
  ]);
}

/** Today's date in Israel, "YYYY-MM-DD". */
export function israelToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
}

export type WeeklySupplier = {
  id: number;
  name: string;
  closeDow: number | null;
  closeTime: string;
};

export async function getWeeklySuppliers(): Promise<WeeklySupplier[]> {
  const rows = await sql`
    SELECT id, name, default_close_dow, default_close_time FROM suppliers
    WHERE is_weekly = TRUE AND is_active = TRUE ORDER BY sort_order, id`;
  return rows.map((s) => ({
    id: s.id as number,
    name: s.name as string,
    closeDow: (s.default_close_dow as number) ?? null,
    closeTime: s.default_close_time ? String(s.default_close_time).slice(0, 5) : "",
  }));
}

export type RoundDraft = {
  pickupDate: string;
  pickupHours: string;
  weekNote: string;
  whatsappGroupLink: string;
  /** "YYYY-MM-DDTHH:MM" Israel time, or "" for no automatic opening. */
  opensAt: string;
  suppliers: { supplierId: number; closesAt: string }[];
};

/** "YYYY-MM-DDTHH:MM" for a supplier's default closing before this pickup. */
export function defaultCloseFor(pickupDate: string, s: WeeklySupplier): string {
  const dow = s.closeDow ?? new Date(`${pickupDate}T12:00:00Z`).getUTCDay();
  return `${closeDateFor(pickupDate, dow)}T${s.closeTime || "18:00"}`;
}

/**
 * Defaults for the next round (spec 4.1): a week after the latest round (or
 * the next default pickup weekday), the weekly supplier used least recently,
 * its default closing time, automatic opening on the configured day and
 * hour, and last round's WhatsApp group link.
 */
export async function suggestNextRound(): Promise<RoundDraft> {
  const [last, history, weekly, openDow, openTime, pickupDow] = await Promise.all([
    sql`SELECT pickup_date, pickup_hours, whatsapp_group_link FROM rounds ORDER BY pickup_date DESC LIMIT 1`,
    sql`SELECT r.id, COALESCE(array_agg(rs.supplier_id) FILTER (WHERE rs.supplier_id IS NOT NULL), '{}') AS ids
        FROM rounds r LEFT JOIN round_suppliers rs ON rs.round_id = r.id
        GROUP BY r.id, r.pickup_date ORDER BY r.pickup_date`,
    getWeeklySuppliers(),
    getSetting("open_dow"),
    getSetting("open_time"),
    getSetting("default_pickup_dow"),
  ]);

  const today = israelToday();
  let pickupDate: string;
  if (last.length && dateKey(last[0].pickup_date) >= today) {
    pickupDate = weeklyDates(dateKey(last[0].pickup_date), 2)[1];
  } else {
    // The next default pickup weekday after today.
    const dow = pickupDow === "" ? 4 : Number(pickupDow);
    const inAWeek = weeklyDates(today, 2)[1];
    pickupDate = closeDateFor(inAWeek, dow);
    if (pickupDate <= today) pickupDate = weeklyDates(pickupDate, 2)[1];
  }

  const supplierId = nextWeeklySupplier(
    history.map((h) => (h.ids as number[]).map(Number)),
    weekly.map((w) => w.id),
  );
  const supplier = weekly.find((w) => w.id === supplierId);
  const opensDate = closeDateFor(pickupDate, openDow === "" ? 0 : Number(openDow));

  return {
    pickupDate,
    pickupHours: last.length ? (last[0].pickup_hours as string) : "",
    weekNote: "",
    whatsappGroupLink: last.length ? (last[0].whatsapp_group_link as string) : "",
    opensAt: `${opensDate}T${openTime || "08:00"}`,
    suppliers: supplier ? [{ supplierId: supplier.id, closesAt: defaultCloseFor(pickupDate, supplier) }] : [],
  };
}

/**
 * Creates a round. Times come as Israel-local "YYYY-MM-DDTHH:MM" strings and
 * are converted to timestamps in SQL.
 */
export async function createRound(d: RoundDraft): Promise<number> {
  const rows = await sql`
    INSERT INTO rounds (pickup_date, pickup_hours, week_note, whatsapp_group_link, opens_at, summary_token)
    VALUES (${d.pickupDate}, ${d.pickupHours}, ${d.weekNote}, ${d.whatsappGroupLink},
            (NULLIF(${d.opensAt}, '')::timestamp AT TIME ZONE 'Asia/Jerusalem'),
            ${randomBytes(18).toString("hex")})
    RETURNING id`;
  const id = rows[0].id as number;
  await setRoundSuppliers(id, d.suppliers);
  return id;
}

export async function setRoundSuppliers(roundId: number, suppliers: { supplierId: number; closesAt: string }[]) {
  await sql.transaction([
    sql`DELETE FROM round_suppliers WHERE round_id = ${roundId}`,
    ...suppliers.map(
      (s) => sql`
        INSERT INTO round_suppliers (round_id, supplier_id, closes_at)
        VALUES (${roundId}, ${s.supplierId}, (${s.closesAt}::timestamp AT TIME ZONE 'Asia/Jerusalem'))`,
    ),
  ]);
}

export type AdminRound = {
  id: number;
  status: string;
  pickupDate: string;
  lockedAt: string | null;
  lockedBy: string;
  summaryToken: string;
  draft: RoundDraft;
  supplierNames: string;
};

/** A round with its times as Israel-local input values, for the admin form. */
export async function getAdminRound(id: number): Promise<AdminRound | null> {
  const rows = await sql`
    SELECT id, status, pickup_date, pickup_hours, week_note, whatsapp_group_link, summary_token, locked_by,
           locked_at, to_char(opens_at AT TIME ZONE 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI') AS opens_local
    FROM rounds WHERE id = ${id}`;
  const r = rows[0];
  if (!r) return null;
  const sup = await sql`
    SELECT rs.supplier_id, s.name,
           to_char(rs.closes_at AT TIME ZONE 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI') AS closes_local
    FROM round_suppliers rs JOIN suppliers s ON s.id = rs.supplier_id
    WHERE rs.round_id = ${id} ORDER BY rs.closes_at`;
  return {
    id,
    status: r.status as string,
    pickupDate: dateKey(r.pickup_date),
    lockedAt: r.locked_at ? String(r.locked_at instanceof Date ? r.locked_at.toISOString() : r.locked_at) : null,
    lockedBy: r.locked_by as string,
    summaryToken: r.summary_token as string,
    supplierNames: sup.map((s) => s.name as string).join(", "),
    draft: {
      pickupDate: dateKey(r.pickup_date),
      pickupHours: r.pickup_hours as string,
      weekNote: r.week_note as string,
      whatsappGroupLink: r.whatsapp_group_link as string,
      opensAt: (r.opens_local as string) || "",
      suppliers: sup.map((s) => ({ supplierId: s.supplier_id as number, closesAt: s.closes_local as string })),
    },
  };
}

/** Rounds for pickers and lists, newest first. */
export async function listRounds(limit = 60) {
  const rows = await sql`
    SELECT r.id, r.pickup_date, r.status,
           COALESCE((SELECT string_agg(s.name, ', ' ORDER BY rs.closes_at) FROM round_suppliers rs
                     JOIN suppliers s ON s.id = rs.supplier_id WHERE rs.round_id = r.id), '') AS suppliers,
           (SELECT COUNT(*)::int FROM orders o WHERE o.round_id = r.id) AS order_count,
           (SELECT COALESCE(SUM(total_amount), 0) FROM orders o WHERE o.round_id = r.id) AS orders_total
    FROM rounds r ORDER BY r.pickup_date DESC LIMIT ${limit}`;
  return rows.map((r) => ({
    id: r.id as number,
    pickupDate: dateKey(r.pickup_date),
    status: r.status as string,
    suppliers: r.suppliers as string,
    orderCount: r.order_count as number,
    ordersTotal: Number(r.orders_total),
  }));
}

/**
 * The round an admin page shows by default: the open one, else the latest
 * one that already started (not a future draft), else the newest.
 */
export async function defaultRoundId(): Promise<number | null> {
  const rows = await sql`
    SELECT id FROM rounds
    ORDER BY (status = 'open') DESC, (status <> 'draft') DESC, pickup_date DESC LIMIT 1`;
  return rows.length ? (rows[0].id as number) : null;
}

/**
 * Defaults for a round on a given pickup date (used when a duty period lays
 * out its weeks ahead of time): the weekly supplier alternates from the
 * rounds before that date, other fields as in suggestNextRound().
 */
export async function draftForDate(pickupDate: string): Promise<RoundDraft> {
  const [last, history, weekly, openDow, openTime] = await Promise.all([
    sql`SELECT pickup_hours, whatsapp_group_link FROM rounds WHERE pickup_date < ${pickupDate}::date ORDER BY pickup_date DESC LIMIT 1`,
    sql`SELECT r.id, COALESCE(array_agg(rs.supplier_id) FILTER (WHERE rs.supplier_id IS NOT NULL), '{}') AS ids
        FROM rounds r LEFT JOIN round_suppliers rs ON rs.round_id = r.id
        WHERE r.pickup_date < ${pickupDate}::date
        GROUP BY r.id, r.pickup_date ORDER BY r.pickup_date`,
    getWeeklySuppliers(),
    getSetting("open_dow"),
    getSetting("open_time"),
  ]);
  const supplierId = nextWeeklySupplier(
    history.map((h) => (h.ids as number[]).map(Number)),
    weekly.map((w) => w.id),
  );
  const supplier = weekly.find((w) => w.id === supplierId);
  const opensDate = closeDateFor(pickupDate, openDow === "" ? 0 : Number(openDow));
  return {
    pickupDate,
    pickupHours: last.length ? (last[0].pickup_hours as string) : "",
    weekNote: "",
    whatsappGroupLink: last.length ? (last[0].whatsapp_group_link as string) : "",
    opensAt: `${opensDate}T${openTime || "08:00"}`,
    suppliers: supplier ? [{ supplierId: supplier.id, closesAt: defaultCloseFor(pickupDate, supplier) }] : [],
  };
}

/**
 * Moves a round's pickup to another weekday of the same week (Thursday by
 * default, sometimes Wednesday). Duty members and admins can do this from the
 * duty screens. Not once the pickup has happened or the round is locked, not
 * into the past, and not to before a supplier's closing time.
 */
export async function movePickupDay(roundId: number, dow: number): Promise<{ pickupDate: string; from: string } | { error: string }> {
  if (dow !== 3 && dow !== 4) return { error: "אפשר להעביר רק לרביעי או לחמישי" };
  const r = await sql`SELECT pickup_date, status FROM rounds WHERE id = ${roundId}`;
  if (!r.length) return { error: "הסבב לא נמצא" };
  if (r[0].status === "collected" || r[0].status === "locked") return { error: "האיסוף כבר התקיים" };
  const from = dateKey(r[0].pickup_date);
  const to = sameWeekDay(from, dow);
  if (to === from) return { pickupDate: to, from };
  if (to < israelToday()) return { error: "אי אפשר להעביר את האיסוף לתאריך שעבר" };
  const late = await sql`
    SELECT 1 FROM round_suppliers WHERE round_id = ${roundId}
      AND closes_at >= (${to}::date::timestamp AT TIME ZONE 'Asia/Jerusalem') LIMIT 1`;
  if (late.length) return { error: "ההזמנות מהספק נסגרות אחרי היום הזה. יש לפנות למנהלים." };
  try {
    await sql`UPDATE rounds SET pickup_date = ${to}::date WHERE id = ${roundId}`;
  } catch (e) {
    if (String(e).includes("rounds_pickup_date_key")) return { error: "כבר קיים סבב בתאריך הזה" };
    throw e;
  }
  return { pickupDate: to, from };
}
