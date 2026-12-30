import Link from "next/link";
import { notFound } from "next/navigation";
import { getIntakeRows, roundInfo } from "@/lib/accounts";
import { formatDay } from "@/lib/format";
import IntakeScreen from "@/components/admin/IntakeScreen";

export const dynamic = "force-dynamic";

export default async function IntakePage({ params }: { params: { roundId: string } }) {
  const id = Number(params.roundId);
  const round = await roundInfo(id);
  if (!round) notFound();
  const rows = await getIntakeRows(id);
  const locked = round.status === "locked";
  return (
    <main className="space-y-3 max-w-xl">
      <div className="flex justify-between items-center">
        <h1 className="text-xl font-bold">קליטת תשלומים · {formatDay(round.pickupDate)}</h1>
        <Link href={`/woadmin/rounds/${id}`} className="text-sm text-green-800 hover:underline">לסבב</Link>
      </div>
      {locked && <p className="bg-stone-100 rounded-lg px-3 py-2 text-sm">הסבב נעול. תיקון נעשה בתנועה ידנית בכרטיס הלקוח.</p>}
      <IntakeScreen rows={rows} saveUrl={`/api/admin/rounds/${id}/intake`} locked={locked} />
    </main>
  );
}
