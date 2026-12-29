// One-time email codes (verification_codes): a new customer's first order,
// and "החשבון שלי" sign-in. 6 digits, valid 15 minutes, 5 wrong tries.
// Sending is throttled per email: one code per 60 seconds (inside that window
// the code already sent stays valid) and at most 5 an hour.
import { randomInt } from "crypto";
import { sql } from "./db";
import { sendVerificationCodeEmail } from "./emails";

export type CodePurpose = "new_customer" | "account_login" | "admin_login";

export async function sendCode(
  purpose: CodePurpose,
  email: string,
  phoneDigits = "",
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const recent = await sql`
    SELECT COUNT(*)::int AS n,
           COALESCE(MAX(created_at) > NOW() - INTERVAL '60 seconds', FALSE) AS too_soon
    FROM verification_codes
    WHERE purpose = ${purpose} AND email = ${email} AND created_at > NOW() - INTERVAL '1 hour'`;
  if ((recent[0].n as number) >= 5) {
    return { ok: false, error: "נשלחו יותר מדי קודים. אפשר לנסות שוב בעוד שעה.", status: 429 };
  }
  if (recent[0].too_soon) return { ok: true };

  const code = String(randomInt(100000, 1000000));
  await sql`
    INSERT INTO verification_codes (purpose, email, phone_digits, code, expires_at)
    VALUES (${purpose}, ${email}, ${phoneDigits}, ${code}, NOW() + INTERVAL '15 minutes')`;
  try {
    await sendVerificationCodeEmail(email, code, purpose);
  } catch (e) {
    console.error("verification email failed", e);
    return { ok: false, error: "שליחת הקוד נכשלה. כדאי לבדוק את כתובת המייל.", status: 500 };
  }
  return { ok: true };
}

/**
 * Checks a code against the latest live one for this purpose and email (and
 * phone, for new customers, so a code can't be reused for another number).
 * A correct code deletes every code for that email and purpose.
 */
export async function checkCode(
  purpose: CodePurpose,
  email: string,
  code: string,
  phoneDigits = "",
): Promise<"ok" | "expired" | "wrong"> {
  const rows = await sql`
    SELECT id, code, attempts FROM verification_codes
    WHERE purpose = ${purpose} AND email = ${email} AND phone_digits = ${phoneDigits} AND expires_at > NOW()
    ORDER BY id DESC LIMIT 1`;
  const row = rows[0];
  if (!row || (row.attempts as number) >= 5) return "expired";
  if (row.code !== code.trim()) {
    await sql`UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ${row.id}`;
    return "wrong";
  }
  await sql`DELETE FROM verification_codes WHERE purpose = ${purpose} AND email = ${email}`;
  return "ok";
}
