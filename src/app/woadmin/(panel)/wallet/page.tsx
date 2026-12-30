// Admin wallet page (spec 4.12): balance, holder, the next transporter's
// outlook, all actions, and the history per round with CSV export.
import Link from "next/link";
import { defaultRoundId, listRounds } from "@/lib/rounds";
import {
  ADMIN_ENTRY_TYPES,
  currentHolder,
  nextTransportOutlook,
  outstandingDeposits,
  roundSupplierDue,
  walletHistory,
  walletSuppliers,
} from "@/lib/wallet";
import RoundSelect from "@/components/admin/RoundSelect";
import WalletSummary from "@/components/admin/WalletSummary";
import WalletActions from "@/components/admin/WalletActions";
import WalletHistory from "@/components/admin/WalletHistory";

export const dynamic = "force-dynamic";

export default async function WalletPage({ searchParams }: { searchParams: { round?: string } }) {
  const all = searchParams.round === "all";
  const roundId = all ? null : Number(searchParams.round) || (await defaultRoundId());
  const [rounds, outlook, holder, outstanding, suppliers, history, due] = await Promise.all([
    listRounds(30),
    nextTransportOutlook(),
    currentHolder(),
    outstandingDeposits(),
    walletSuppliers(),
    walletHistory(roundId),
    roundId ? roundSupplierDue(roundId) : Promise.resolve(null),
  ]);
  const round = rounds.find((r) => r.id === roundId);
  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">ארנק</h1>
        <a href={`/api/admin/wallet/export${roundId ? `?round=${roundId}` : ""}`} className="text-sm text-green-800 underline">
          ייצוא CSV
        </a>
      </div>
      <WalletSummary outlook={outlook} holder={holder} />
      {outstanding.length > 0 && (
        <p className="text-sm text-stone-600">
          כסף של תורנים שעוד לא הוחזר: {outstanding.map((o) => `${o.name} (${o.amount} ₪)`).join(", ")}
        </p>
      )}
      <div className="flex items-center gap-3 flex-wrap">
        <RoundSelect rounds={rounds} value={roundId} basePath="/woadmin/wallet" />
        <Link href={all ? "/woadmin/wallet" : "/woadmin/wallet?round=all"} className="text-sm text-green-800 underline">
          {all ? "סבב אחד" : "כל ההיסטוריה"}
        </Link>
      </div>
      <section className="grid lg:grid-cols-[22rem_1fr] gap-4 items-start">
        <div>
          {round && round.status !== "locked" ? (
            <WalletActions
              postUrl="/api/admin/wallet"
              mode="admin"
              roundId={roundId}
              canPaySupplier={Boolean(due && due.cost > 0)}
              canCount
              entryTypes={ADMIN_ENTRY_TYPES}
              suppliers={suppliers}
              outstanding={outstanding}
              supplierDue={due?.due ?? 0}
              supplierName={due?.supplierName ?? ""}
              expectedBalance={outlook.balance}
            />
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-stone-500">
                {all ? "לרישום תנועה יש לבחור סבב." : "הסבב נעול. תנועה חדשה נרשמת בלי סבב:"}
              </p>
              <WalletActions
                postUrl="/api/admin/wallet"
                mode="admin"
                roundId={null}
                canPaySupplier={false}
                canCount
                entryTypes={ADMIN_ENTRY_TYPES.filter((t) => t !== "supplier_payment")}
                suppliers={suppliers}
                outstanding={outstanding}
                supplierDue={0}
                supplierName=""
                expectedBalance={outlook.balance}
              />
            </div>
          )}
        </div>
        <WalletHistory rows={history} canDelete />
      </section>
    </main>
  );
}
