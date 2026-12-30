import Link from "next/link";
import { defaultRoundId } from "@/lib/rounds";
import SheetView from "@/components/distribution/SheetView";

export const dynamic = "force-dynamic";

export default async function AdminSheetPage({ params, searchParams }: { params: { kind: string }; searchParams: { round?: string } }) {
  const roundId = Number(searchParams.round) || (await defaultRoundId());
  if (!roundId) return <p className="text-stone-500">אין סבבים.</p>;
  return (
    <SheetView
      roundId={roundId}
      kind={params.kind}
      back={<Link href={`/woadmin/reports?round=${roundId}`} className="text-sm text-teal-800 underline">לדוחות</Link>}
    />
  );
}
