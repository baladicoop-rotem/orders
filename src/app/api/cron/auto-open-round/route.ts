import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { dateKey, nextThursday } from "@/lib/types";
import { buildWeeklyBookkeepingReportEmailHtml, getAllRoundsCashTotals, getBookkeepingRoundReportData } from "@/lib/reports";
import { sendMail } from "@/lib/mailer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Exact users.name match, same convention as DISTRIBUTION_SUMMARY_RECIPIENT_NAME
// in reports/distribution/page.tsx.
const WEEKLY_REPORT_RECIPIENT_NAMES = ["מיה קפלן", "אביב"];

export async function GET(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!expected || auth !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const rows = await sql`
    UPDATE round_types
    SET ordering_open = TRUE, next_delivery_date = ${nextThursday()}
    WHERE slug = 'regular' AND ordering_open = FALSE
    RETURNING id
  `;

  // Best-effort: a report/email failure must never surface as a failure of
  // the round-reopening above (same "confirmation email is best-effort"
  // philosophy as POST /api/orders).
  let reportSent = 0;
  try {
    reportSent = await sendWeeklyBookkeepingReport();
  } catch (err) {
    console.error("weekly bookkeeping report failed", err);
  }

  return NextResponse.json({ ok: true, opened: rows.length > 0, reportSent });
}

async function sendWeeklyBookkeepingReport(): Promise<number> {
  // Every round whose delivery happened in the past week, regardless of round
  // type — the two round types disambiguate purely by delivery_date (see
  // CLAUDE.md), so no round_types join is needed here.
  const finishedRounds = (await sql`
    SELECT DISTINCT o.delivery_date
    FROM orders o
    WHERE o.delivery_date >= CURRENT_DATE - 7 AND o.delivery_date < CURRENT_DATE
    ORDER BY o.delivery_date`) as { delivery_date: string }[];

  if (!finishedRounds.length) return 0;

  const [rounds, allRoundsTotals, recipientRows] = (await Promise.all([
    Promise.all(finishedRounds.map((r) => getBookkeepingRoundReportData(dateKey(r.delivery_date)))),
    getAllRoundsCashTotals(),
    sql`SELECT email FROM users WHERE name = ANY(${WEEKLY_REPORT_RECIPIENT_NAMES}) AND email <> ''`,
  ])) as [
    Awaited<ReturnType<typeof getBookkeepingRoundReportData>>[],
    Awaited<ReturnType<typeof getAllRoundsCashTotals>>,
    { email: string }[],
  ];

  const recipientEmails = new Set(recipientRows.map((r) => r.email));
  // Always CC the system's own inbox as an archive copy, per admin request.
  if (process.env.GMAIL_USER) recipientEmails.add(process.env.GMAIL_USER);
  if (!recipientEmails.size) return 0;

  const html = buildWeeklyBookkeepingReportEmailHtml({
    rounds,
    allRoundsTotals,
    sentAt: new Date().toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" }),
  });
  const subject = `דו"ח שבועי — הנהלת חשבונות (${rounds.map((r) => r.roundLabel).join(", ")})`;

  const emails = Array.from(recipientEmails);
  const results = await Promise.allSettled(emails.map((email) => sendMail(email, subject, html)));
  let sent = 0;
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      sent++;
    } else {
      console.error("weekly bookkeeping report email failed for", emails[i], r.reason);
    }
  });
  return sent;
}
