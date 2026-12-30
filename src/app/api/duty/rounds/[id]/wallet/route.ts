// Duty members' wallet actions for their own round (spec 4.12):
// - transporter: "שילמתי" (supplier payment)
// - host: end-of-distribution count
// - both: stock purchase, money they added themselves, repayments, and
//   "קיבלתי את הארנק" (they now hold it).
import { NextRequest, NextResponse } from "next/server";
import { getDutyAccess } from "@/lib/duty";
import { DUTY_ENTRY_TYPES, addWalletEntry, recordCount, recordHandover, type WalletEntryType } from "@/lib/wallet";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const roundId = Number(params.id);
  const access = await getDutyAccess(roundId);
  if (!access) return NextResponse.json({ error: "אין הרשאה לסבב הזה" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

  if (b.action === "count") {
    if (!access.kinds.includes("host")) return fail("ספירת הארנק היא של המארח/ת", 403);
    const res = await recordCount(roundId, Number(b.counted), String(b.note || ""), access.actor);
    if ("error" in res) return fail(res.error);
    return NextResponse.json({ ok: true, diff: res.diff });
  }
  if (b.action === "receive") {
    if (!access.customerId) return fail("מנהלים רושמים מסירה במסך הארנק");
    const err = await recordHandover(access.customerId, roundId, access.actor);
    if (err) return fail(err);
    return NextResponse.json({ ok: true });
  }

  const type = b.type as WalletEntryType;
  if (!DUTY_ENTRY_TYPES.includes(type)) return fail("סוג תנועה לא מוכר");
  if (type === "supplier_payment" && !access.kinds.includes("transport")) return fail("התשלום לספק נרשם ע״י המוביל/ה", 403);
  // Duty members put in their own money only.
  const customerId = type === "deposit" && !access.isAdmin ? access.customerId : b.customerId;
  const err = await addWalletEntry({ type, amount: Number(b.amount), roundId, supplierId: b.supplierId, customerId, note: b.note }, access.actor);
  if (err) return fail(err);
  return NextResponse.json({ ok: true });
}
