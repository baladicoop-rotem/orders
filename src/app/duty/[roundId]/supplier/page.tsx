import Link from "next/link";
import { notFound } from "next/navigation";
import { getDutyAccess } from "@/lib/duty";
import { roundInfo } from "@/lib/accounts";
import { getRoundHost, getStockLines, getSupplierPlans } from "@/lib/purchasing";
import { formatPickupDate } from "@/lib/format";
import SupplierSheet from "@/components/admin/SupplierSheet";
import PrintButton from "@/components/PrintButton";
import PickupDayToggle from "@/components/distribution/PickupDayToggle";
import WalletActions from "@/components/admin/WalletActions";
import { roundSupplierDue, walletBalance } from "@/lib/wallet";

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
        <Link href="/account" className="text-teal-800 underline">כניסה ל&quot;החשבון שלי&quot;</Link>
      </main>
    );
  }
  const [plans, stock, host, due, balance] = await Promise.all([
    getSupplierPlans(id),
    getStockLines(id),
    getRoundHost(id),
    roundSupplierDue(id),
    walletBalance(),
  ]);
  return (
    <main className="max-w-xl mx-auto p-3 space-y-3">
      <div className="flex justify-between items-center no-print">
        <h1 className="text-xl font-bold">איסוף מהספק · {formatPickupDate(round.pickupDate)}</h1>
        <div className="flex gap-2 items-center">
          <PrintButton />
          <Link href={access.isAdmin ? `/woadmin/purchasing?round=${id}` : "/account"} className="text-sm text-teal-800 underline">
            {access.isAdmin ? "חזרה" : "החשבון שלי"}
          </Link>
        </div>
      </div>
      <div className="no-print">
        <PickupDayToggle roundId={id} dow={new Date(`${round.pickupDate}T12:00:00Z`).getUTCDay()} disabled={round.status === "collected" || round.status === "locked"} />
      </div>
      <SupplierSheet plans={plans} stock={stock} host={host} pickupDate={round.pickupDate} detailed={false} />
      {due.cost > 0 && (
        <div className="no-print space-y-1">
          <WalletActions
            postUrl={`/api/duty/rounds/${id}/wallet`}
            mode="duty"
            roundId={id}
            canPaySupplier
            canCount={false}
            entryTypes={[]}
            suppliers={[]}
            outstanding={[]}
            supplierDue={due.due}
            supplierName={due.supplierName}
            expectedBalance={balance}
            payOnly
          />
          <Link href={`/duty/${id}/wallet`} className="text-sm text-teal-800 underline">
            לארנק (כמה יש בו, הוספת כסף, קניית מלאי)
          </Link>
        </div>
      )}
    </main>
  );
}
