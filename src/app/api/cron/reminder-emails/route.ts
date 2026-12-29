import { NextRequest, NextResponse } from "next/server";
import { getOrdersWithPickupByDate, sendReminderEmail } from "@/lib/emails";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Runs once a day at 15:00 UTC = 18:00 Israel time during IDT (roughly
// late March-late October, most of the year). During IST (winter) this lands
// at 17:00 Israel time instead, an hour early. Same DST tradeoff as the
// Friday auto-open-round cron: Vercel Cron schedules run in UTC with no
// timezone support, so a single fixed offset can't hit the same local hour
// year-round — an hour-early reminder in winter is an acceptable
// approximation rather than a reason to trigger this twice a day.
export async function GET(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!expected || auth !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const deliveryDate = tomorrowDateKeyInIsrael();
  const orders = await getOrdersWithPickupByDate(deliveryDate);
  const pending = orders.filter((o) => o.email && !o.reminder_sent_at);

  const results = await Promise.allSettled(pending.map((order) => sendReminderEmail(order)));
  let sent = 0;
  let failed = 0;
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      sent++;
    } else {
      failed++;
      console.error("auto reminder email failed for order", pending[i].id, r.reason);
    }
  });

  return NextResponse.json({ ok: true, deliveryDate, sent, failed });
}

function tomorrowDateKeyInIsrael(): string {
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const [y, m, d] = todayKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}
