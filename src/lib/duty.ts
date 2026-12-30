// Week-scoped access for duty members (spec 4.9). Duty members are customers,
// not admin users: they sign in through "החשבון שלי" and get a round's duty
// screens only while they hold a slot (or are the slot's partner) in that
// round, the round isn't locked, and it's their week (pickup within a week
// either side of today). Admins (NextAuth session) always pass.
import { sql } from "./db";
import { getAccountCustomerId } from "./account";
import { getAdmin } from "./auth";
import { israelToday } from "./rounds";

export type DutyKind = "transport" | "host";
export type DutyAccess = { actor: string; customerId: number | null; kinds: DutyKind[]; isAdmin: boolean };

const WINDOW_DAYS = 7;

/** Rounds this customer is on duty for right now, for links in "החשבון שלי". */
export async function currentDutyRounds(customerId: number) {
  const today = israelToday();
  const rows = await sql`
    SELECT r.id, r.pickup_date, array_agg(DISTINCT s.kind) AS kinds
    FROM duty_slots s JOIN rounds r ON r.id = s.round_id
    WHERE (s.customer_id = ${customerId} OR s.partner_customer_id = ${customerId})
      AND r.status <> 'locked'
      AND r.pickup_date BETWEEN ${today}::date - ${WINDOW_DAYS}::int AND ${today}::date + ${WINDOW_DAYS}::int
    GROUP BY r.id ORDER BY r.pickup_date`;
  return rows.map((r) => ({ roundId: r.id as number, pickupDate: r.pickup_date, kinds: r.kinds as DutyKind[] }));
}

/** Who may use this round's duty screens, or null. `need` limits it to one slot kind. */
export async function getDutyAccess(roundId: number, need?: DutyKind): Promise<DutyAccess | null> {
  const admin = await getAdmin();
  if (admin) return { actor: `admin:${admin.name}`, customerId: null, kinds: ["transport", "host"], isAdmin: true };
  const customerId = getAccountCustomerId();
  if (!customerId) return null;
  const mine = (await currentDutyRounds(customerId)).find((r) => r.roundId === roundId);
  if (!mine || (need && !mine.kinds.includes(need))) return null;
  const c = await sql`SELECT name FROM customers WHERE id = ${customerId}`;
  return { actor: `duty:${c[0]?.name ?? customerId}`, customerId, kinds: mine.kinds, isAdmin: false };
}
