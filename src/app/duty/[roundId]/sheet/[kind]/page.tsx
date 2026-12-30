// The host's printable sheets for their week.
import Link from "next/link";
import { getDutyAccess } from "@/lib/duty";
import SheetView from "@/components/distribution/SheetView";

export const dynamic = "force-dynamic";

export default async function DutySheetPage({ params }: { params: { roundId: string; kind: string } }) {
  const id = Number(params.roundId);
  const access = await getDutyAccess(id, "host");
  if (!access) {
    return (
      <main className="max-w-md mx-auto p-6 mt-12 text-center space-y-3">
        <p>המסך הזה פתוח רק למארח/ת של השבוע.</p>
        <Link href="/account" className="text-teal-800 underline">כניסה ל&quot;החשבון שלי&quot;</Link>
      </main>
    );
  }
  return (
    <main className="max-w-5xl mx-auto p-3">
      <SheetView roundId={id} kind={params.kind} back={<Link href={`/duty/${id}/distribution`} className="text-sm text-teal-800 underline">חזרה</Link>} />
    </main>
  );
}
