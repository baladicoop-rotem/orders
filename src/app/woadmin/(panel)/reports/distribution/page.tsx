import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ROUND_DATE_COOKIE, dateKey, formatPrice, resolveRoundDateParam, roundDateLabel } from "@/lib/types";
import Link from "next/link";
import PrintButton from "@/components/PrintButton";
import WhatsAppSendButton from "@/components/WhatsAppSendButton";
import { waLink } from "@/lib/whatsapp";
import {
  UNASSIGNED_VOLUNTEER,
  buildAllVolunteersWhatsAppText,
  buildPickupPointWhatsAppText,
  buildVolunteerWhatsAppText,
  getVolunteerAssignments,
  volunteerGroupOrders,
  volunteerGroupTotal,
} from "@/lib/reports";
import RoundDateSelect from "@/components/RoundDateSelect";

export const dynamic = "force-dynamic";

// Distribution summaries go to one coordinator's WhatsApp rather than to
// each volunteer individually — her phone is looked up from Users management
// so it stays current without a code change if it's ever updated there.
const DISTRIBUTION_SUMMARY_RECIPIENT_NAME = "מיה קפלן";

export default async function DistributionReportPage({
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
        <h1 className="text-2xl font-bold mb-4">דו&quot;ח חלוקה</h1>
        <p className="text-stone-500">אין עדיין הזמנות במערכת.</p>
      </main>
    );
  }

  const [{ volunteerEntries }, orders, recipientRows] = await Promise.all([
    getVolunteerAssignments(selectedDate),
    sql`
      SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount), 0) AS total
      FROM orders WHERE delivery_date = ${selectedDate}`,
    sql`SELECT phone FROM users WHERE name = ${DISTRIBUTION_SUMMARY_RECIPIENT_NAME} AND is_active = TRUE LIMIT 1`,
  ]);
  const recipientPhone = (recipientRows[0]?.phone as string) || "";

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4 no-print">
        <h1 className="text-2xl font-bold">דו&quot;ח חלוקה — {roundDateLabel(selectedDate, selectedRoundSlug)}</h1>
        <div className="flex gap-2">
          <RoundDateSelect
            value={selectedDate}
            basePath="/woadmin/reports/distribution"
            options={dates.map((d) => ({
              value: dateKey(d.delivery_date),
              label: roundDateLabel(dateKey(d.delivery_date), d.round_slug),
            }))}
          />
          {recipientPhone && volunteerEntries.length > 0 && (
            <WhatsAppSendButton
              link={waLink(recipientPhone, buildAllVolunteersWhatsAppText(selectedDate, volunteerEntries))}
              label={`שליחת סיכום ל${DISTRIBUTION_SUMMARY_RECIPIENT_NAME}`}
            />
          )}
          <PrintButton />
        </div>
      </div>

      <p className="mb-6 font-medium">
        {(orders[0].n as number)} הזמנות · סה&quot;כ {formatPrice(Number(orders[0].total))}
      </p>

      <h3 className="font-bold mb-2">סיכום לפי מתנדב/ת</h3>
      {volunteerEntries.length > 0 ? (
        <table className="w-full text-sm bg-white rounded-xl border border-stone-200 mb-6">
          <thead className="bg-stone-50 text-right">
            <tr>
              <th className="p-2">מתנדב/ת</th>
              <th className="p-2 w-24">הזמנות</th>
              <th className="p-2 w-28">סה&quot;כ</th>
            </tr>
          </thead>
          <tbody>
            {volunteerEntries.map(([volunteerName, group]) => (
              <tr key={volunteerName} className="border-t border-stone-100">
                <td className="p-2 font-medium">
                  {volunteerName === UNASSIGNED_VOLUNTEER ? (
                    <span className="text-amber-600">{volunteerName}</span>
                  ) : (
                    volunteerName
                  )}
                </td>
                <td className="p-2">{volunteerGroupOrders(group).length}</td>
                <td className="p-2">{formatPrice(volunteerGroupTotal(group))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-stone-400 mb-6">אין הזמנות בסבב זה</p>
      )}

      {volunteerEntries.map(([volunteerName, group]) => (
        <div key={volunteerName} className="mb-6">
          <h3 className="font-bold mb-2 flex items-center gap-2 flex-wrap">
            <span>
              {volunteerName === UNASSIGNED_VOLUNTEER ? (
                <span className="text-amber-600">{volunteerName}</span>
              ) : (
                volunteerName
              )}{" "}
              <span className="text-stone-500 font-normal">
                · סה&quot;כ לתשלום: {formatPrice(volunteerGroupTotal(group))}
              </span>
            </span>
            {group.phone && (
              <span className="no-print">
                <WhatsAppSendButton
                  link={waLink(group.phone, buildVolunteerWhatsAppText(selectedDate, volunteerName, group))}
                  label="שליחת סיכום למתנדב/ת"
                />
              </span>
            )}
          </h3>

          {Array.from(group.pickupGroups.entries()).map(([pointId, pg]) => {
            const pointTotal = pg.rows.reduce((s, r) => s + Number(r.total_amount), 0);
            return (
              <div key={pointId} className="mb-3 mr-3">
                <h4 className="font-medium mb-1 text-stone-700 flex items-center gap-2 flex-wrap">
                  <span>
                    {pg.pointName}{" "}
                    <span className="text-stone-400 font-normal">
                      ({pg.rows.length} הזמנות · סה&quot;כ {formatPrice(pointTotal)})
                    </span>
                  </span>
                  {pg.phone && (
                    <span className="no-print">
                      <WhatsAppSendButton
                        link={waLink(
                          pg.phone,
                          buildPickupPointWhatsAppText(selectedDate, pg, volunteerName, group.phone)
                        )}
                        label="שליחת סיכום לנקודה"
                      />
                    </span>
                  )}
                </h4>
                {(pg.contactName || pg.address || pg.phone) && (
                  <p className="text-xs text-stone-400 mb-1">
                    {pg.contactName && <>אצל {pg.contactName}</>}
                    {pg.address && <>{pg.contactName ? ", " : ""}{pg.address}</>}
                    {pg.phone && (
                      <>
                        {" · "}
                        <span dir="ltr">{pg.phone}</span>
                      </>
                    )}
                  </p>
                )}
                <table className="w-full text-sm bg-white rounded-xl border border-stone-200">
                  <thead className="bg-stone-50 text-right">
                    <tr>
                      <th className="p-2">שם</th>
                      <th className="p-2">טלפון</th>
                      <th className="p-2 w-28">לתשלום</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pg.rows.map((r) => (
                      <tr key={r.id as number} className="border-t border-stone-100">
                        <td className="p-2">
                          <Link href={`/woadmin/orders/${r.id}`} className="text-green-700 hover:underline">
                            {r.customer_name as string}
                          </Link>
                        </td>
                        <td className="p-2" dir="ltr">{r.phone as string}</td>
                        <td className="p-2 font-medium">{formatPrice(Number(r.total_amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-stone-300 font-bold">
                      <td className="p-2" colSpan={2}>סה&quot;כ</td>
                      <td className="p-2">{formatPrice(pointTotal)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            );
          })}

          {group.homeDeliveries.length > 0 && (
            <div className="mb-3 mr-3">
              <h4 className="font-medium mb-1 text-stone-700">
                משלוחים לבית{" "}
                <span className="text-stone-400 font-normal">({group.homeDeliveries.length} הזמנות)</span>
              </h4>
              <table className="w-full text-sm bg-white rounded-xl border border-stone-200">
                <thead className="bg-stone-50 text-right">
                  <tr>
                    <th className="p-2">שם</th>
                    <th className="p-2">טלפון</th>
                    <th className="p-2">כתובת</th>
                    <th className="p-2 w-28">לתשלום</th>
                  </tr>
                </thead>
                <tbody>
                  {group.homeDeliveries.map((r) => (
                    <tr key={r.id as number} className="border-t border-stone-100">
                      <td className="p-2">
                        <Link href={`/woadmin/orders/${r.id}`} className="text-green-700 hover:underline">
                          {r.customer_name as string}
                        </Link>
                      </td>
                      <td className="p-2" dir="ltr">{r.phone as string}</td>
                      <td className="p-2">{r.delivery_address as string}</td>
                      <td className="p-2 font-medium">{formatPrice(Number(r.total_amount))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </main>
  );
}
