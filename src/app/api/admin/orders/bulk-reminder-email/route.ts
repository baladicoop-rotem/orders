import { NextRequest, NextResponse } from "next/server";
import { getOrdersWithPickupByDate, sendReminderEmail } from "@/lib/emails";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const date = String(body.date || "");
  if (!date) return NextResponse.json({ error: "חסר תאריך סבב" }, { status: 400 });

  const orders = await getOrdersWithPickupByDate(date);
  const withEmail = orders.filter((o) => o.email);

  const results = await Promise.allSettled(withEmail.map((order) => sendReminderEmail(order)));

  let sent = 0;
  let failed = 0;
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      sent++;
    } else {
      failed++;
      console.error("bulk reminder email failed for order", withEmail[i].id, r.reason);
    }
  });

  return NextResponse.json({ ok: true, sent, failed });
}
