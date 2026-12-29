import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { formatDateHe } from "@/lib/types";
import { buildBookkeepingReportEmailHtml, getAllRoundsCashTotals, getBookkeepingRoundReportData } from "@/lib/reports";
import { sendMail } from "@/lib/mailer";
import { getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const deliveryDate = String(body.delivery_date || "");
  const recipientIds: number[] = Array.isArray(body.recipient_user_ids)
    ? body.recipient_user_ids.map(Number).filter(Number.isFinite)
    : [];

  if (!deliveryDate) return NextResponse.json({ error: "חסר תאריך סבב" }, { status: 400 });
  if (!recipientIds.length) return NextResponse.json({ error: "לא נבחרו נמענים" }, { status: 400 });

  const role = await getSessionRole();

  const [recipients, roundData, allRoundsTotals, senderRows] = (await Promise.all([
    sql`SELECT name, email FROM users WHERE id = ANY(${recipientIds}) AND is_admin = TRUE AND email <> ''`,
    getBookkeepingRoundReportData(deliveryDate),
    getAllRoundsCashTotals(),
    sql`SELECT name FROM users WHERE id = ${role?.userId ?? 0}`,
  ])) as [
    { name: string; email: string }[],
    Awaited<ReturnType<typeof getBookkeepingRoundReportData>>,
    Awaited<ReturnType<typeof getAllRoundsCashTotals>>,
    { name: string }[],
  ];

  if (!recipients.length) return NextResponse.json({ error: "לא נמצאו נמענים תקינים" }, { status: 400 });

  const html = buildBookkeepingReportEmailHtml({
    ...roundData,
    ...allRoundsTotals,
    sentByName: senderRows[0]?.name || "מנהל/ת המערכת",
    sentAt: `${formatDateHe(new Date().toISOString())} ${new Date().toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}`,
  });

  const subject = `דו"ח הנהלת חשבונות — ${roundData.roundLabel}`;
  const results = await Promise.allSettled(recipients.map((r) => sendMail(r.email, subject, html)));
  let sent = 0;
  let failed = 0;
  results.forEach((r) => {
    if (r.status === "fulfilled") {
      sent++;
    } else {
      failed++;
      console.error("bookkeeping report email failed", r.reason);
    }
  });

  return NextResponse.json({ ok: true, sent, failed });
}
