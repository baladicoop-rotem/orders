// The week's duty member (or an admin) moves the pickup between Thursday and
// Wednesday of the same week. Admins get an email when a duty member does it.
import { NextRequest, NextResponse } from "next/server";
import { getSetting } from "@/lib/db";
import { getDutyAccess } from "@/lib/duty";
import { movePickupDay } from "@/lib/rounds";
import { sendMail } from "@/lib/mailer";
import { escapeHtml, wrap } from "@/lib/emails";
import { formatPickupDate, siteUrl } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const access = await getDutyAccess(id);
  if (!access) return NextResponse.json({ error: "אין הרשאה לסבב הזה" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const res = await movePickupDay(id, Number(b.dow));
  if ("error" in res) return NextResponse.json({ error: res.error }, { status: 400 });
  if (!access.isAdmin && res.pickupDate !== res.from) {
    const to = (await getSetting("admin_email")).trim();
    if (to) {
      const who = escapeHtml(access.actor.replace(/^duty:/, ""));
      try {
        await sendMail(
          to,
          `יום האיסוף הועבר ל${formatPickupDate(res.pickupDate)}`,
          wrap(`<p>שלום,</p><p>${who} העביר/ה את האיסוף מ${formatPickupDate(res.from)} ל${formatPickupDate(res.pickupDate)}.</p>
<p><a href="${siteUrl()}/woadmin/rounds/${id}">לסבב</a></p><p>בלדי בקטמון</p>`),
        );
      } catch (e) {
        console.error("pickup day alert", e);
      }
    }
  }
  return NextResponse.json({ ok: true, pickupDate: res.pickupDate });
}
