// Bulk debt reminder emails (spec 4.4) to everyone owing at least
// debt_reminder_min. WhatsApp reminders are click-through links on the page.
import { NextResponse } from "next/server";
import { getSetting } from "@/lib/db";
import { getBalances } from "@/lib/accounts";
import { sendStatementEmail } from "@/lib/emails";

export const dynamic = "force-dynamic";

export async function POST() {
  const min = Number(await getSetting("debt_reminder_min")) || 0;
  const debtors = (await getBalances()).filter((r) => -r.balance >= min && r.balance < 0);
  let sent = 0;
  let noEmail = 0;
  let failed = 0;
  for (const d of debtors) {
    try {
      if (await sendStatementEmail(d.id, { reminder: true })) sent++;
      else noEmail++;
    } catch (e) {
      console.error("debt reminder", d.id, e);
      failed++;
    }
  }
  return NextResponse.json({ ok: true, sent, noEmail, failed });
}
