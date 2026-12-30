// The duty members' wallet screen for their week (spec 4.12), for a phone.
// Transporter: "שילמתי". Host: the end-of-distribution count. Both: "קיבלתי
// את הארנק", stock purchases, money they added, repayments.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDutyAccess } from "@/lib/duty";
import { roundInfo } from "@/lib/accounts";
import { formatPickupDate } from "@/lib/format";
import {
  DUTY_ENTRY_TYPES,
  currentHolder,
  nextTransportOutlook,
  outstandingDeposits,
  roundSupplierDue,
  walletHistory,
  walletSuppliers,
} from "@/lib/wallet";
import WalletSummary from "@/components/admin/WalletSummary";
import WalletActions from "@/components/admin/WalletActions";
import WalletHistory from "@/components/admin/WalletHistory";

export const dynamic = "force-dynamic";

export default async function DutyWalletPage({ params }: { params: { roundId: string } }) {
  const id = Number(params.roundId);
  const round = await roundInfo(id);
  if (!round) notFound();
  const access = await getDutyAccess(id);
  if (!access) {
    return (
      <main className="max-w-md mx-auto p-6 mt-12 text-center space-y-3">
        <p>המסך הזה פתוח רק לתורני השבוע.</p>
        <Link href="/account" className="text-green-800 underline">כניסה ל&quot;החשבון שלי&quot;</Link>
      </main>
    );
  }
  const [outlook, holder, outstanding, suppliers, history, due] = await Promise.all([
    nextTransportOutlook(),
    currentHolder(),
    outstandingDeposits(),
    walletSuppliers(),
    walletHistory(id),
    roundSupplierDue(id),
  ]);
  const isTransport = access.kinds.includes("transport");
  return (
    <main className="max-w-xl mx-auto p-3 space-y-3">
      <div className="flex justify-between items-center">
        <h1 className="text-xl font-bold">הארנק · {formatPickupDate(round.pickupDate)}</h1>
        <Link href={access.isAdmin ? `/woadmin/wallet?round=${id}` : "/account"} className="text-sm text-green-800 underline">
          {access.isAdmin ? "חזרה" : "החשבון שלי"}
        </Link>
      </div>
      <WalletSummary outlook={outlook} holder={holder} />
      {holder && access.customerId && holder.customerId !== access.customerId && (
        <p className="text-sm text-stone-600">
          אם הארנק עוד לא אצלך, יש לאסוף אותו מ{holder.name}
          {holder.phone ? ` (${holder.phone})` : ""}.
        </p>
      )}
      <WalletActions
        postUrl={`/api/duty/rounds/${id}/wallet`}
        mode="duty"
        roundId={id}
        canPaySupplier={isTransport && due.cost > 0}
        canCount={access.kinds.includes("host")}
        entryTypes={DUTY_ENTRY_TYPES}
        suppliers={suppliers}
        outstanding={outstanding}
        supplierDue={due.due}
        supplierName={due.supplierName}
        expectedBalance={outlook.balance}
        isHolder={access.isAdmin || Boolean(holder && holder.customerId === access.customerId)}
      />
      <h2 className="font-semibold pt-2">תנועות הסבב</h2>
      <WalletHistory rows={history} canDelete={false} />
    </main>
  );
}
