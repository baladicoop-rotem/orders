// Admin sign-in (spec 4.9): NextAuth v4, JWT sessions signed with
// SESSION_SECRET. Two ways in, both only for an active admin `users` row:
// - Google, for admins whose email is a Google account;
// - an emailed one-time code ("email-code" credentials provider), for
//   addresses that aren't. The code is requested via POST /api/admin-login.
import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { sql } from "@/lib/db";
import { checkCode } from "@/lib/verification";

type UserRow = { id: number; email: string; name: string };

// Gmail treats dots in the local part as insignificant and ignores anything
// after a "+", so a plain string match would reject an admin whose stored
// email is written differently from what Google returns. Only for
// gmail.com/googlemail.com: elsewhere dots and "+" are meaningful.
export function normalizeEmailForLogin(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf("@");
  if (at === -1) return trimmed;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  if (domain !== "gmail.com" && domain !== "googlemail.com") return trimmed;
  return `${local.split("+")[0].replace(/\./g, "")}@gmail.com`;
}

export async function findAdminByEmail(email: string): Promise<UserRow | null> {
  const target = normalizeEmailForLogin(email);
  const rows = (await sql`
    SELECT id, email, name FROM users WHERE is_active = TRUE AND is_admin = TRUE AND email <> ''`) as UserRow[];
  return rows.find((r) => normalizeEmailForLogin(r.email) === target) || null;
}

export const authOptions: NextAuthOptions = {
  providers: [
    // Optional: registered only when configured (see /woadmin/login).
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET })]
      : []),
    CredentialsProvider({
      id: "email-code",
      name: "קוד במייל",
      credentials: { email: { type: "email" }, code: { type: "text" } },
      async authorize(credentials) {
        const email = String(credentials?.email || "").trim();
        const code = String(credentials?.code || "").trim();
        if (!email || !code) return null;
        const row = await findAdminByEmail(email);
        if (!row) return null;
        // Codes are stored under the users row's own email (see /api/admin-login).
        const result = await checkCode("admin_login", row.email.trim().toLowerCase(), code);
        if (result !== "ok") return null;
        return { id: String(row.id), email: row.email, name: row.name };
      },
    }),
  ],
  session: { strategy: "jwt" },
  secret: process.env.SESSION_SECRET,
  pages: {
    signIn: "/woadmin/login",
    error: "/woadmin/login",
  },
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "email-code") return true;
      // A redirect URL instead of plain false lets the login page show the
      // exact email Google returned, which is what an admin needs to see
      // when it doesn't match the users row.
      if (!user.email) return "/woadmin/login?error=no_email";
      const row = await findAdminByEmail(user.email);
      if (!row) return `/woadmin/login?error=not_found&email=${encodeURIComponent(user.email)}`;
      return true;
    },
    async jwt({ token, user }) {
      if (user?.email) {
        const row = await findAdminByEmail(user.email);
        if (row) {
          token.userId = row.id;
          token.isAdmin = true;
          token.name = row.name;
        }
      }
      return token;
    },
    async session({ session, token }) {
      session.userId = token.userId ?? 0;
      session.isAdmin = !!token.isAdmin;
      if (token.name && session.user) session.user.name = token.name;
      return session;
    },
  },
};
