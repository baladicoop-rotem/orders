// Daily cron (vercel.json: "0 17 * * *" UTC = 19:00 or 20:00 Israel time;
// Vercel crons run in UTC with no time zone support, and Hobby allows at most
// one run a day). What it does depends on the Israel date:
//
// Every day:
//   - duty reminder 2–3 weeks ahead (spec 4.5), once per slot;
//   - Wednesday-style details to tomorrow's transporter and host, once per slot
//     (the day before pickup, so it also works for a Wednesday pickup).
// Saturday night (מוצאי שבת):
//   - creates next week's round if there isn't one (spec 4.1). Weeks laid out
//     by a duty period already exist as drafts, so this only fills gaps;
//   - confirmation requests to the coming week's duty members (spec 4.5);
//   - the admin reminder: lock last round, free or unconfirmed slots ahead.
//
// Every message is stamped on its slot (duty_slots.reminded_*_at) and never
// sent twice. Authenticated with CRON_SECRET (Vercel sends it as a bearer
// token). Outside the middleware matcher: there's no admin session here.
import { NextRequest, NextResponse } from "next/server";
import { sql, getSetting } from "@/lib/db";
import { createRound, israelToday, refreshRoundStatuses, suggestNextRound } from "@/lib/rounds";
import { sendMail } from "@/lib/mailer";
import { escapeHtml, wrap } from "@/lib/emails";
import { formatDay, formatPickupDate, siteUrl } from "@/lib/format";
import { dateKey } from "@/lib/types";
import { weeklyDates } from "@/lib/domain";
import { sendDutyMessage, type DutyMessageKind } from "@/lib/dutyMessages";
import { SLOT_LABELS, type SlotKind } from "@/lib/roster";

export const dynamic = "force-dynamic";

const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

async function sendAll(ids: number[], kind: DutyMessageKind): Promise<number> {
  let n = 0;
  for (const id of ids) {
    try {
      if (await sendDutyMessage(id, kind)) n++;
    } catch (e) {
      console.error(`duty ${kind} reminder`, id, e);
    }
  }
  return n;
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await refreshRoundStatuses();
  const today = israelToday();
  const isSaturday = new Date(`${today}T12:00:00Z`).getUTCDay() === 6;
  const result: Record<string, unknown> = { ok: true, today };

  // 2–3 weeks ahead, published periods only, not right after the publish
  // email or a fresh sign-up.
  const early = await sql`
    SELECT s.id FROM duty_slots s JOIN rounds r ON r.id = s.round_id JOIN duty_periods p ON p.id = r.duty_period_id
    WHERE p.status = 'published' AND s.customer_id IS NOT NULL AND s.reminded_early_at IS NULL
      AND r.pickup_date BETWEEN ${addDays(today, 14)}::date AND ${addDays(today, 21)}::date
      AND (s.reminded_publish_at IS NULL OR s.reminded_publish_at < NOW() - INTERVAL '5 days')`;
  result.early = await sendAll(early.map((r) => r.id as number), "early");

  const details = await sql`
    SELECT s.id FROM duty_slots s JOIN rounds r ON r.id = s.round_id
    WHERE s.customer_id IS NOT NULL AND s.reminded_details_at IS NULL AND r.pickup_date = ${addDays(today, 1)}::date`;
  result.details = await sendAll(details.map((r) => r.id as number), "details");

  if (!isSaturday) return NextResponse.json(result);

  let created: string | null = null;
  const upcoming = await sql`SELECT 1 FROM rounds WHERE pickup_date > ${today}::date LIMIT 1`;
  if (!upcoming.length) {
    const draft = await suggestNextRound();
    if (draft.suppliers.length) {
      await createRound(draft);
      created = draft.pickupDate;
    }
  }
  result.created = created;

  const confirm = await sql`
    SELECT s.id FROM duty_slots s JOIN rounds r ON r.id = s.round_id
    WHERE s.customer_id IS NOT NULL AND s.confirmed_at IS NULL AND s.reminded_confirm_at IS NULL
      AND r.pickup_date > ${today}::date AND r.pickup_date <= ${addDays(today, 7)}::date`;
  result.confirm = await sendAll(confirm.map((r) => r.id as number), "confirm");

  const [unlocked, gaps] = await Promise.all([
    sql`SELECT id, pickup_date FROM rounds WHERE pickup_date < ${today}::date AND status <> 'locked' ORDER BY pickup_date`,
    sql`
      SELECT r.pickup_date, s.kind, c.name, s.confirmed_at FROM duty_slots s JOIN rounds r ON r.id = s.round_id
      LEFT JOIN customers c ON c.id = s.customer_id
      WHERE r.pickup_date > ${today}::date AND r.pickup_date <= ${weeklyDates(today, 3)[2]}::date
        AND (s.customer_id IS NULL OR s.confirmed_at IS NULL)
      ORDER BY r.pickup_date, s.kind DESC`,
  ]);
  const to = (await getSetting("admin_email")).trim();
  let mailed = false;
  if (to && (unlocked.length || created || gaps.length)) {
    const items = unlocked
      .map((r) => `<li>סבב ${formatDay(dateKey(r.pickup_date))}: <a href="${siteUrl()}/woadmin/rounds/${r.id}">עדכון מלאי, חוסרים ותשלומים ונעילה</a></li>`)
      .join("");
    const gapItems = gaps
      .map(
        (g) =>
          `<li>${formatPickupDate(dateKey(g.pickup_date))} · ${SLOT_LABELS[g.kind as SlotKind]}: ${
            g.name ? `${escapeHtml(g.name)} עוד לא אישר/ה` : "<b>פנוי</b>"
          }</li>`,
      )
      .join("");
    const html = wrap(`
<p>שלום,</p>
${items ? `<p>לפני פתיחת הסבב הבא, כדאי לעדכן:</p><ul>${items}</ul>` : ""}
${gapItems ? `<p>תורנויות בשבועיים הקרובים שדורשות תשומת לב (<a href="${siteUrl()}/woadmin/duty">ללוח</a>):</p><ul>${gapItems}</ul>` : ""}
${created ? `<p>נוצר סבב חדש לאיסוף ב-${formatDay(created)}. הוא ייפתח להזמנות אוטומטית. אפשר לבדוק את הספק, מועדי הסגירה וההערה לשבוע <a href="${siteUrl()}/woadmin/rounds">בניהול הסבבים</a>.</p>` : ""}
<p>בלדי בקטמון</p>`);
    try {
      await sendMail(to, "תזכורת שבועית — בלדי בקטמון", html);
      mailed = true;
    } catch (e) {
      console.error("weekly admin reminder", e);
    }
  }
  result.unlocked = unlocked.length;
  result.mailed = mailed;
  return NextResponse.json(result);
}
