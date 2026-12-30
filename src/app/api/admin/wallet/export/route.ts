// Wallet history as CSV (spec 4.12), all rounds or ?round=<id>.
import { NextRequest } from "next/server";
import { csvResponse } from "@/lib/csv";
import { WALLET_ENTRY_LABELS, walletHistory } from "@/lib/wallet";
import { formatDay } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const round = req.nextUrl.searchParams.get("round");
  const rows = await walletHistory(round ? Number(round) : null);
  return csvResponse(
    round ? `wallet-round-${round}.csv` : "wallet.csv",
    ["תאריך", "סבב", "סוג", "סכום", "ספק / לקוח", "הערה", "נרשם ע״י"],
    rows.map((r) => [
      formatDay(r.createdAt),
      r.pickupDate ? formatDay(r.pickupDate) : "",
      WALLET_ENTRY_LABELS[r.type],
      r.amount,
      r.party,
      r.note,
      r.createdBy,
    ]),
  );
}
