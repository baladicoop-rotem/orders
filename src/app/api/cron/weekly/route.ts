// Weekly cron, Saturday evening (vercel.json: "0 17 * * 6" UTC = 19:00 or
// 20:00 Israel time; Vercel crons run in UTC with no time zone support).
//
// 1. Creates next week's round if there isn't one yet, with the default
//    supplier, closing time and opening time (spec 4.1). The round opens by
//    itself at opens_at (Sunday morning by default): rounds.ts applies the
//    open/close transitions lazily on every visit, so no other cron is needed.
//    An admin who created the round already, or deleted opens_at to skip a
//    week, is left alone.
// 2. Emails the admin reminder: update stock, shortages and payments of the
//    previous round and lock it (spec 4.1).
//
// Authenticated with CRON_SECRET (Vercel sends it as a bearer token). Outside
// the middleware matcher: there's no admin session on a cron call.
import { NextRequest, NextResponse } from "next/server";
import { sql, getSetting } from "@/lib/db";
import { createRound, israelToday, refreshRoundStatuses, suggestNextRound } from "@/lib/rounds";
import { sendMail } from "@/lib/mailer";
import { wrap } from "@/lib/emails";
import { formatDay, siteUrl } from "@/lib/format";
import { dateKey } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await refreshRoundStatuses();
  const today = israelToday();

  let created: string | null = null;
  const upcoming = await sql`SELECT 1 FROM rounds WHERE pickup_date > ${today}::date LIMIT 1`;
  if (!upcoming.length) {
    const draft = await suggestNextRound();
    if (draft.suppliers.length) {
      await createRound(draft);
      created = draft.pickupDate;
    }
  }

  const unlocked = await sql`
    SELECT id, pickup_date FROM rounds WHERE pickup_date < ${today}::date AND status <> 'locked' ORDER BY pickup_date`;
  const to = (await getSetting("admin_email")).trim();
  let mailed = false;
  if (to && (unlocked.length || created)) {
    const items = unlocked
      .map((r) => `<li>סבב ${formatDay(dateKey(r.pickup_date))}: <a href="${siteUrl()}/woadmin/rounds/${r.id}">עדכון מלאי, חוסרים ותשלומים ונעילה</a></li>`)
      .join("");
    const html = wrap(`
<p>שלום,</p>
${items ? `<p>לפני פתיחת הסבב הבא, כדאי לעדכן:</p><ul>${items}</ul>` : ""}
${created ? `<p>נוצר סבב חדש לאיסוף ב-${formatDay(created)}. הוא ייפתח להזמנות אוטומטית. אפשר לבדוק את הספק, מועדי הסגירה וההערה לשבוע <a href="${siteUrl()}/woadmin/rounds">בניהול הסבבים</a>.</p>` : ""}
<p>בלדי בקטמון</p>`);
    try {
      await sendMail(to, "תזכורת שבועית — בלדי בקטמון", html);
      mailed = true;
    } catch (e) {
      console.error("weekly admin reminder", e);
    }
  }
  return NextResponse.json({ ok: true, created, unlocked: unlocked.length, mailed });
}
