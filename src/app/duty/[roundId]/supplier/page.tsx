import Link from "next/link";
import { notFound } from "next/navigation";
import { getDutyAccess } from "@/lib/duty";
import { roundInfo } from "@/lib/accounts";
import { getRoundHost, getStockLines, getSupplierPlans } from "@/lib/purchasing";
import { formatPickupDate } from "@/lib/format";
import SupplierSheet from "@/components/admin/SupplierSheet";
import PrintButton from "@/components/PrintButton";

export const dynamic = "force-dynamic";

// The transporter's phone screen (spec 4.10): what to collect, what to pay,
// and the host's address, which is shown only here, signed in.
export default async function DutySupplierPage({ params }: { params: { roundId: string } }) {
  const id = Number(params.roundId);
  const round = await roundInfo(id);
  if (!round) notFound();
  const access = await getDutyAccess(id, "transport");
  if (!access) {
    return (
      <main className="max-w-md mx-auto p-6 mt-12 text-center space-y-3">
        <p>המסך הזה פתוח רק למוביל/ה של השבוע.</p>
        <Link href="/account" className="text-green-800 underline">כניסה ל&quot;החשבון שלי&quot;</Link>
      </main>
    );
  }
  const [plans, stock, host] = await Promise.all([getSupplierPlans(id), getStockLines(id), getRoundHost(id)]);
  return (
    <main className="max-w-xl mx-auto p-3 space-y-3">
      <div className="flex justify-between items-center no-print">
        <h1 className="text-xl font-bold">איסוף מהספק · {formatPickupDate(round.pickupDate)}</h1>
        <div className="flex gap-2 items-center">
          <PrintButton />
          <Link href={access.isAdmin ? `/woadmin/purchasing?round=${id}` : "/account"} className="text-sm text-green-800 underline">
            {access.isAdmin ? "חזרה" : "החשבון שלי"}
          </Link>
        </div>
      </div>
      <SupplierSheet plans={plans} stock={stock} host={host} pickupDate={round.pickupDate} detailed={false} />
    </main>
  );
}
