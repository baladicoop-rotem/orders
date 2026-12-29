// Checkout summary (spec 3.3): prices the cart server-side, with the
// surcharge for this customer. Also tells the form who is ordering:
//   'session' - signed in to "החשבון שלי" (balance included)
//   'known'   - not signed in, but the phone belongs to a customer
//   'new'     - unknown phone: the form asks for details and a code
//   null      - not signed in and no phone typed yet
// The balance is only ever returned to a signed-in customer, never to
// someone who merely typed a phone number.
import { NextRequest, NextResponse } from "next/server";
import { getAccountCustomerId } from "@/lib/account";
import { balanceLine } from "@/lib/domain";
import { findCustomerIdByPhone, getCustomer, getOpenRound } from "@/lib/shop";
import { balanceBeforeOrder, computeTotals, getOrderFor, resolveLines, summaryLines, type IncomingItem } from "@/lib/orders";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const items: IncomingItem[] = Array.isArray(body.items) ? body.items : [];
  const phone = String(body.phone || "").trim();

  const round = await getOpenRound();
  if (!round || !round.isOrderable) {
    return NextResponse.json({ error: "ההזמנות סגורות כרגע", code: "closed" }, { status: 403 });
  }

  const sessionId = getAccountCustomerId();
  const sessionCustomer = sessionId ? await getCustomer(sessionId) : null;
  let who: "session" | "known" | "new" | null = null;
  let customer = sessionCustomer;
  if (sessionCustomer) who = "session";
  else if (phone) {
    const id = await findCustomerIdByPhone(phone);
    customer = id ? await getCustomer(id) : null;
    who = customer ? "known" : "new";
  }

  const existing = customer ? await getOrderFor(round.id, customer.id) : null;
  // Only a signed-in customer edits their existing order; for anyone else the
  // existing order is just reported, and the submit will be refused.
  const editingId = who === "session" && body.editing && existing ? existing.id : null;
  const { lines, unavailable } = await resolveLines(round, items, editingId);
  const totals = await computeTotals(lines, customer, editingId ? existing?.surchargeWaived : false);

  let balance = null;
  if (who === "session" && customer) {
    const before = await balanceBeforeOrder(customer.id, existing?.id ?? null);
    balance = { before, after: balanceLine(before - totals.total) };
  }

  return NextResponse.json({
    who,
    name: who === "session" ? customer?.name : undefined,
    hasExistingOrder: Boolean(existing),
    existingOrderNumber: who === "session" ? existing?.orderNumber : undefined,
    lines: summaryLines(lines),
    unavailable,
    itemsTotal: totals.itemsTotal,
    surcharge: totals.surcharge,
    total: totals.total,
    balance,
  });
}
