// The host's distribution-day screen (spec 4.8): the "baskets are ready"
// group message (the only place the address goes out), orderers to add to
// the group, and links to the sheets, intake and the wallet count.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDutyAccess } from "@/lib/duty";
import { getOrderers, hostMessage, roundHeader, summaryUrl } from "@/lib/distribution";
import { formatPickupDate } from "@/lib/format";
import MessageEditor from "@/components/distribution/MessageEditor";
import OrderersList from "@/components/distribution/OrderersList";
import CopyButton from "@/components/admin/CopyButton";
import PickupDayToggle from "@/components/distribution/PickupDayToggle";

export const dynamic = "force-dynamic";

const btn = "border border-stone-300 rounded-lg px-3 py-2 bg-white hover:bg-stone-50 text-center";

export default async function DutyDistributionPage({ params }: { params: { roundId: string } }) {
  const id = Number(params.roundId);
  const h = await roundHeader(id);
  if (!h) notFound();
  const access = await getDutyAccess(id, "host");
  if (!access) {
    return (
      <main className="max-w-md mx-auto p-6 mt-12 text-center space-y-3">
        <p>המסך הזה פתוח רק למארח/ת של השבוע.</p>
        <Link href="/account" className="text-teal-800 underline">כניסה ל&quot;החשבון שלי&quot;</Link>
      </main>
    );
  }
  const [message, orderers] = await Promise.all([hostMessage(id), getOrderers(id)]);
  return (
    <main className="max-w-xl mx-auto p-3 space-y-4">
      <div className="flex justify-between items-center">
        <h1 className="text-xl font-bold">יום החלוקה · {formatPickupDate(h.pickupDate)}</h1>
        <Link href={access.isAdmin ? `/woadmin/reports?round=${id}` : "/account"} className="text-sm text-teal-800 underline">
          {access.isAdmin ? "חזרה" : "החשבון שלי"}
        </Link>
      </div>
      <PickupDayToggle roundId={id} dow={new Date(`${h.pickupDate}T12:00:00Z`).getUTCDay()} disabled={h.status === "collected" || h.status === "locked"} />
      <div className="grid grid-cols-2 gap-2 text-sm">
        <Link className={btn} href={`/duty/${id}/sheet/labels`}>מדבקות</Link>
        <Link className={btn} href={`/duty/${id}/sheet/pickup`}>רשימת איסוף</Link>
        <Link className={btn} href={`/duty/${id}/intake`}>קליטת תשלומים</Link>
        <Link className={btn} href={`/duty/${id}/wallet`}>ספירת הארנק</Link>
      </div>
      <section className="space-y-2">
        <h2 className="font-semibold">כשהסלים מוכנים: הודעה לקבוצה</h2>
        <p className="text-xs text-stone-500">אפשר לערוך לפני ההעתקה. זה המקום היחיד שבו הכתובת שלך נשלחת.</p>
        <MessageEditor initial={message} groupLink={h.groupLink} />
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">ריכוז ההזמנות לקבוצה</h2>
        <div className="flex gap-2 items-center flex-wrap text-sm">
          <CopyButton text={summaryUrl(h.summaryToken)} label="העתקת הקישור" />
          <a href={`/summary/${h.summaryToken}`} target="_blank" rel="noreferrer" className="text-teal-800 underline">פתיחה</a>
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">מזמינים להוספה לקבוצה</h2>
        <OrderersList orderers={orderers} />
      </section>
    </main>
  );
}
