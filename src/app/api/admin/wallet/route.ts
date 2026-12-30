// Admin wallet actions (spec 4.12): add an entry, record a count, record who
// holds the wallet.
import { NextRequest, NextResponse } from "next/server";
import { adminActor } from "@/lib/auth";
import { ADMIN_ENTRY_TYPES, addWalletEntry, recordCount, recordHandover, type WalletEntryType } from "@/lib/wallet";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const actor = await adminActor();
  const roundId = b.roundId ? Number(b.roundId) : null;
  if (b.action === "count") {
    const res = await recordCount(roundId, Number(b.counted), String(b.note || ""), actor);
    if ("error" in res) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json({ ok: true, diff: res.diff });
  }
  if (b.action === "handover") {
    const err = await recordHandover(Number(b.customerId), roundId, actor);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  if (!ADMIN_ENTRY_TYPES.includes(b.type as WalletEntryType)) {
    return NextResponse.json({ error: "סוג תנועה לא מוכר" }, { status: 400 });
  }
  const err = await addWalletEntry(
    { type: b.type, amount: Number(b.amount), roundId, supplierId: b.supplierId, customerId: b.customerId, note: b.note },
    actor,
  );
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
