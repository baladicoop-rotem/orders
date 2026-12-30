import { getBalances } from "@/lib/accounts";
import { csvResponse } from "@/lib/csv";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await getBalances();
  return csvResponse(
    "balances.csv",
    ["שם", "טלפון", "מייל", "יתרה", "איסוף אחרון"],
    rows.map((r) => [r.name, r.phone, r.email, r.balance, r.lastPickup || ""]),
  );
}
