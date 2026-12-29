// "החשבון שלי" sign-in (spec 3.5): phone or email -> a code to the email on
// file -> a signed session cookie. Step 1 sends { identifier }, step 2 sends
// { identifier, code }. The code always goes to the customer's registered
// email, never to an address the visitor typed in, so knowing someone's
// phone number isn't enough to get in.
import { NextRequest, NextResponse } from "next/server";
import { setAccountCookie } from "@/lib/account";
import { maskEmail, normalizeEmail } from "@/lib/domain";
import { findCustomerIdByPhone, findCustomerIdsByEmail, getCustomer, type Customer } from "@/lib/shop";
import { checkCode, sendCode } from "@/lib/verification";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function resolve(identifier: string): Promise<Customer | "ambiguous" | null> {
  if (identifier.includes("@")) {
    const ids = await findCustomerIdsByEmail(identifier);
    if (ids.length > 1) return "ambiguous";
    return ids.length ? getCustomer(ids[0]) : null;
  }
  const id = await findCustomerIdByPhone(identifier);
  return id ? getCustomer(id) : null;
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const identifier = String(body.identifier || "").trim();
  const code = String(body.code || "").trim();
  if (!identifier) return fail("יש להזין טלפון או מייל", 400);

  const customer = await resolve(identifier);
  if (customer === "ambiguous") {
    return fail("כמה חשבונות רשומים עם המייל הזה. אפשר להיכנס עם מספר הטלפון.", 400);
  }
  if (!customer) return fail("לא מצאנו חשבון עם הפרטים האלה. אפשר לנסות טלפון אחר, או לפנות לצוות.", 404);
  const email = normalizeEmail(customer.email);
  if (!email) return fail("אין כתובת מייל רשומה בחשבון הזה. יש לפנות לצוות.", 400);

  if (!code || body.resend) {
    const sent = await sendCode("account_login", email);
    if (!sent.ok) return fail(sent.error, sent.status);
    return NextResponse.json({ sent: true, maskedEmail: maskEmail(email) });
  }

  const check = await checkCode("account_login", email, code);
  if (check === "expired") return fail("הקוד פג תוקף. אפשר לבקש קוד חדש.", 400);
  if (check === "wrong") return fail("הקוד שגוי", 400);
  const res = NextResponse.json({ ok: true });
  await setAccountCookie(res, customer.id);
  return res;
}
