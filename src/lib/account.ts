// "החשבון שלי" sessions (spec 3.5). Customers aren't NextAuth users: they sign
// in with an emailed code, and the session is a signed cookie holding just
// the customer id and an expiry. The admin panel's NextAuth session is
// separate and unaffected.
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getSetting } from "./db";

export const ACCOUNT_COOKIE = "baladi_account";

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not set");
  return "dev-only-account-secret";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(`account:${payload}`).digest("base64url");
}

/** The signed-in customer's id, or null. For server components and route handlers. */
export function getAccountCustomerId(): number | null {
  const raw = cookies().get(ACCOUNT_COOKIE)?.value;
  if (!raw) return null;
  const [id, exp, mac] = raw.split(".");
  if (!id || !exp || !mac) return null;
  const expected = Buffer.from(sign(`${id}.${exp}`));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  return Number(id) || null;
}

export async function setAccountCookie(res: NextResponse, customerId: number) {
  const days = Number(await getSetting("account_session_days")) || 30;
  const exp = Math.floor(Date.now() / 1000) + days * 24 * 60 * 60;
  const payload = `${customerId}.${exp}`;
  res.cookies.set(ACCOUNT_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: days * 24 * 60 * 60,
  });
}

export function clearAccountCookie(res: NextResponse) {
  res.cookies.set(ACCOUNT_COOKIE, "", { path: "/", maxAge: 0 });
}
