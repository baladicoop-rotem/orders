// The round's order summary as CSV (spec 5).
import { NextRequest } from "next/server";
import { csvResponse } from "@/lib/csv";
import { getRoundSheet } from "@/lib/distribution";
import { defaultRoundId } from "@/lib/rounds";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const roundId = Number(req.nextUrl.searchParams.get("round")) || (await defaultRoundId());
  const rows = roundId ? await getRoundSheet(roundId) : [];
  return csvResponse(
    `summary-${roundId}.csv`,
    ["מס׳ הזמנה", "שם", "טלפון", "פריטים", "סכום ההזמנה", "יתרה קודמת", "לתשלום / זכות", "סכום", "הערות"],
    rows.map((r) => [
      r.orderNumber,
      r.name,
      r.phone,
      r.items.map((i) => `${i.name} × ${i.supplied != null && i.supplied < i.quantity ? i.supplied : i.quantity}`).join("; "),
      r.orderNet,
      r.prevBalance,
      r.balance.label,
      r.balance.amount,
      r.notes,
    ]),
  );
}
