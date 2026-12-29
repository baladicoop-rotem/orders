import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ROUND_DATE_COOKIE, dateKey, resolveRoundDateParam, roundDateLabel } from "@/lib/types";
import { getOrdersWithPickupByDate, buildReminderWhatsAppText } from "@/lib/emails";
import { waLink } from "@/lib/whatsapp";
import WhatsAppReminderRow from "@/components/WhatsAppReminderRow";
import RoundDateSelect from "@/components/RoundDateSelect";

export const dynamic = "force-dynamic";

export default async function WhatsAppRemindersPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  const dates = (await sql`
    SELECT DISTINCT o.delivery_date, r.slug AS round_slug
    FROM orders o JOIN round_types r ON r.id = o.round_type_id
    WHERE o.delivery_date IS NOT NULL
    ORDER BY o.delivery_date DESC LIMIT 20`) as { delivery_date: string; round_slug: string }[];
  const cookieDate = cookies().get(ROUND_DATE_COOKIE)?.value;
  const selectedDate = resolveRoundDateParam(searchParams.date, cookieDate, dates);
  const selectedRoundSlug = dates.find((d) => dateKey(d.delivery_date) === selectedDate)?.round_slug || "regular";

  if (!selectedDate) {
    return (
      <main>
        <h1 className="text-2xl font-bold mb-4">תזכורות בווטסאפ</h1>
        <p className="text-stone-500">אין עדיין הזמנות במערכת.</p>
      </main>
    );
  }

  const orders = await getOrdersWithPickupByDate(selectedDate);
  const withPhone = orders.filter((o) => o.phone);
  const rows = await Promise.all(
    withPhone.map(async (o) => ({
      orderNumber: o.order_number,
      customerName: o.customer_name,
      phone: o.phone,
      destination: o.is_home_delivery ? `משלוח: ${o.delivery_address}` : o.pickup_name || "-",
      totalAmount: Number(o.total_amount),
      link: waLink(o.phone, await buildReminderWhatsAppText(o)),
    }))
  );

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h1 className="text-2xl font-bold">תזכורות בווטסאפ — {roundDateLabel(selectedDate, selectedRoundSlug)}</h1>
        <RoundDateSelect
          value={selectedDate}
          basePath="/woadmin/whatsapp-reminders"
          options={dates.map((d) => ({
            value: dateKey(d.delivery_date),
            label: roundDateLabel(dateKey(d.delivery_date), d.round_slug),
          }))}
        />
      </div>

      <p className="text-stone-500 text-sm mb-4">
        {rows.length} הזמנות עם מספר טלפון. לחצו &quot;שליחה בווטסאפ&quot; ליד כל הזמנה — זה פותח את ווטסאפ
        עם הודעה מוכנה, ורק צריך ללחוץ שליחה שם.
      </p>

      <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-right">
            <tr>
              <th className="p-3">מס&apos;</th>
              <th className="p-3">שם</th>
              <th className="p-3">טלפון</th>
              <th className="p-3">יעד</th>
              <th className="p-3">סכום</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <WhatsAppReminderRow key={r.orderNumber} {...r} />
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-stone-400">
                  אין הזמנות עם מספר טלפון בסבב זה
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
