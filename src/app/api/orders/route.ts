// Order submission (spec 3.3) and edits of the open round's order (3.5).
//
// Who is ordering:
// - Signed in to "החשבון שלי": that customer. May edit their existing order
//   for the round (the client sends editing: true once it has loaded it).
// - Not signed in, phone known: that customer, with the details already on
//   file (an anonymous submit never changes a customer's name or email). If
//   they already ordered this round they must sign in to change it.
// - Unknown phone: a new customer. First submit emails a code and returns
//   needsVerification. The resubmit with the code creates the customer as
//   'pending', places the order, and signs them in.
//
// Prices, availability, the surcharge and the ledger charge are all
// computed server-side (src/lib/orders.ts). The confirmation email is
// best-effort: the order stands even if it fails.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getAccountCustomerId, setAccountCookie } from "@/lib/account";
import { balanceLine, normalizeEmail, normalizePhone } from "@/lib/domain";
import { sendOrderConfirmation } from "@/lib/emails";
import { findCustomerIdByPhone, getBalance, getCustomer, getOpenRound, type Customer } from "@/lib/shop";
import { computeTotals, getOrderFor, resolveLines, saveOrder, summaryLines, type IncomingItem } from "@/lib/orders";
import { checkCode, sendCode } from "@/lib/verification";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, ...extra }, { status });

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const items: IncomingItem[] = Array.isArray(body.items) ? body.items : [];
    const notes = String(body.notes || "").trim().slice(0, 1000);
    const phone = String(body.phone || "").trim();

    const round = await getOpenRound();
    if (!round || !round.isOrderable) return fail("ההזמנות סגורות כרגע", 403, { code: "closed" });
    if (!items.length) return fail("הסל ריק", 400);

    // ---- who is ordering
    const sessionId = getAccountCustomerId();
    let customer: Customer | null = sessionId ? await getCustomer(sessionId) : null;
    const viaSession = Boolean(customer);
    if (!customer) {
      if (normalizePhone(phone).length < 9) return fail("יש להזין מספר טלפון", 400);
      const id = await findCustomerIdByPhone(phone);
      customer = id ? await getCustomer(id) : null;
    }

    // ---- existing order this round
    const existing = customer ? await getOrderFor(round.id, customer.id) : null;
    if (existing && !(viaSession && body.editing)) {
      return viaSession
        ? fail(`כבר יש לך הזמנה בסבב הזה (מס' ${existing.orderNumber}).`, 409, { code: "existing_order" })
        : fail("כבר קיימת הזמנה בסבב הזה על מספר הטלפון הזה. כדי לשנות אותה יש להיכנס לחשבון שלי.", 409, {
            code: "login_required",
          });
    }

    // ---- the cart
    const { lines, unavailable } = await resolveLines(round, items, existing?.id ?? null);
    if (unavailable.length) {
      return fail("חלק מהמוצרים בסל כבר אינם זמינים. הסל עודכן, אפשר לבדוק ולשלוח שוב.", 409, {
        code: "unavailable",
        unavailable,
      });
    }
    if (!lines.length) return fail("הסל ריק", 400);

    // ---- a new customer: verify the email, then create them
    let isNewCustomer = false;
    if (!customer) {
      const name = String(body.name || "").trim().slice(0, 200);
      const email = normalizeEmail(String(body.email || ""));
      const address = String(body.address || "").trim().slice(0, 300);
      const phoneDigits = normalizePhone(phone);
      if (!name) return fail("יש למלא שם", 400);
      if (!/^\S+@\S+\.\S+$/.test(email)) return fail("כתובת המייל אינה תקינה", 400);
      if (!/^0\d{8,9}$/.test(phoneDigits)) return fail("מספר הטלפון אינו תקין", 400);

      const code = String(body.verificationCode || "").trim();
      if (!code || body.resendCode) {
        const sent = await sendCode("new_customer", email, phoneDigits);
        if (!sent.ok) return fail(sent.error, sent.status);
        return NextResponse.json({ needsVerification: true });
      }
      const check = await checkCode("new_customer", email, code, phoneDigits);
      if (check === "expired") return fail("הקוד פג תוקף. אפשר לבקש קוד חדש.", 400, { needsVerification: true });
      if (check === "wrong") return fail("הקוד שגוי", 400, { needsVerification: true });

      // ON CONFLICT: two submits with the same new phone at once.
      await sql`
        INSERT INTO customers (name, phone, phone_digits, email, address, on_mailing_list, status)
        VALUES (${name}, ${phone}, ${phoneDigits}, ${email}, ${address}, ${Boolean(body.mailingList)}, 'pending')
        ON CONFLICT (phone_digits) WHERE phone_digits <> '' AND merged_into_id IS NULL DO NOTHING`;
      const id = await findCustomerIdByPhone(phoneDigits);
      customer = id ? await getCustomer(id) : null;
      if (!customer) return fail("שגיאה ביצירת הלקוח", 500);
      isNewCustomer = true;
    }

    // ---- save
    const totals = await computeTotals(lines, customer, existing?.surchargeWaived ?? false);
    const { orderId, orderNumber } = await saveOrder({ round, customer, lines, totals, notes, editedBy: "customer" });

    try {
      await sendOrderConfirmation(orderId, { updated: Boolean(existing) });
    } catch (e) {
      console.error("confirmation email failed", e);
    }

    // The balance only goes back to someone who proved who they are.
    const signedIn = viaSession || isNewCustomer;
    const res = NextResponse.json({
      ok: true,
      orderNumber,
      updated: Boolean(existing),
      summary: {
        orderNumber,
        pickupDate: round.pickupDate,
        pickupHours: round.pickupHours,
        lines: summaryLines(lines),
        itemsTotal: totals.itemsTotal,
        surcharge: totals.surcharge,
        total: totals.total,
        balance: signedIn ? balanceLine(await getBalance(customer.id)) : null,
        updated: Boolean(existing),
      },
    });
    if (isNewCustomer) await setAccountCookie(res, customer.id);
    return res;
  } catch (e) {
    console.error(e);
    return fail("שגיאה בשמירת ההזמנה", 500);
  }
}
