import Link from "next/link";
import { notFound } from "next/navigation";
import { getDutyAccess } from "@/lib/duty";
import { getIntakeRows, roundInfo } from "@/lib/accounts";
import { formatDay } from "@/lib/format";
import IntakeScreen from "@/components/admin/IntakeScreen";

export const dynamic = "force-dynamic";

// The host's phone screen on pickup day (spec 4.4, 4.9).
export default async function DutyIntakePage({ params }: { params: { roundId: string } }) {
  const id = Number(params.roundId);
  const round = await roundInfo(id);
  if (!round) notFound();
  const access = await getDutyAccess(id, "host");
  if (!access) {
    return (
      <main className="max-w-md mx-auto p-6 mt-12 text-center space-y-3">
        <p>המסך הזה פתוח רק למארח/ת של השבוע.</p>
        <Link href="/account" className="text-green-800 underline">כניסה ל&quot;החשבון שלי&quot;</Link>
      </main>
    );
  }
  const rows = await getIntakeRows(id);
  return (
    <main className="max-w-xl mx-auto p-3 space-y-3">
      <div className="flex justify-between items-center">
        <h1 className="text-xl font-bold">קליטת תשלומים · {formatDay(round.pickupDate)}</h1>
        <Link href="/account" className="text-sm text-green-800 underline">החשבון שלי</Link>
      </div>
      <IntakeScreen rows={rows} saveUrl={`/api/duty/rounds/${id}/intake`} locked={round.status === "locked"} />
    </main>
  );
}
