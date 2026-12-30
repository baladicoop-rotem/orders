// One duty period's board (spec 4.5): assign, publish, print, export, and
// the text for posting the board in the group.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBoard, getPeriod } from "@/lib/roster";
import { boardGroupText } from "@/lib/dutyMessages";
import { formatDay } from "@/lib/format";
import DutyBoard from "@/components/admin/DutyBoard";
import { PublishButton } from "@/components/admin/DutyPeriodForms";
import CopyButton from "@/components/admin/CopyButton";
import PrintButton from "@/components/PrintButton";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { draft: "בעבודה (לא פורסם)", published: "פורסם — פתוח להרשמה", ended: "הסתיים" };

export default async function DutyPeriodPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const period = await getPeriod(id);
  if (!period) notFound();
  const [weeks, text] = await Promise.all([getBoard(id), boardGroupText(id)]);
  const free = weeks.reduce((n, w) => n + (w.slots.transport && !w.slots.transport.customerId ? 1 : 0) + (w.slots.host && !w.slots.host.customerId ? 1 : 0), 0);
  return (
    <main className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold">{period.name}</h1>
          <p className="text-sm text-stone-500">
            {formatDay(period.startsOn)}–{formatDay(period.endsOn)} · {STATUS[period.status] || period.status} · {free} משבצות פנויות
          </p>
        </div>
        <div className="flex gap-2 items-center flex-wrap no-print">
          <PublishButton periodId={id} status={period.status} />
          <CopyButton text={text} label="העתקת הלוח לקבוצה" />
          <a href={`/api/admin/duty/periods/${id}/export`} className="text-sm text-teal-800 underline">CSV</a>
          <PrintButton />
          <Link href="/woadmin/duty" className="text-sm text-teal-800 underline">כל הסידורים</Link>
        </div>
      </div>
      <DutyBoard weeks={weeks} />
    </main>
  );
}
