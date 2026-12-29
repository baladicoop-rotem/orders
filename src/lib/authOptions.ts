import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { sql } from "@/lib/db";

type UserRow = { id: number; email: string; is_admin: boolean; is_volunteer: boolean; name: string };

// Gmail (and Google Workspace on googlemail.com) treats dots in the local
// part as insignificant and ignores anything after a "+" — mia.caplan@gmail.com,
// miacaplan@gmail.com and mia.caplan+x@gmail.com are the same inbox to Google,
// but a plain string match would treat them as different logins. Only applied
// to gmail.com/googlemail.com, since dots and "+" are meaningful on most other
// providers and stripping them there could wrongly merge two real accounts.
function normalizeEmailForLogin(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf("@");
  if (at === -1) return trimmed;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  if (domain !== "gmail.com" && domain !== "googlemail.com") return trimmed;
  return `${local.split("+")[0].replace(/\./g, "")}@gmail.com`;
}

async function findActiveUserByEmail(email: string): Promise<UserRow | null> {
  const target = normalizeEmailForLogin(email);
  const rows = (await sql`
    SELECT id, email, is_admin, is_volunteer, name FROM users WHERE is_active = TRUE`) as UserRow[];
  return rows.find((r) => normalizeEmailForLogin(r.email) === target) || null;
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  session: { strategy: "jwt" },
  secret: process.env.SESSION_SECRET,
  pages: {
    signIn: "/woadmin/login",
    error: "/woadmin/login",
  },
  callbacks: {
    async signIn({ user }) {
      // Returning a redirect URL (rather than just false) instead of NextAuth's
      // generic AccessDenied error lets the login page show the *exact* email
      // Google sent back — the class of bug this exists for is an admin-typed
      // email that looks right but doesn't byte-for-byte match what Google
      // returns (case, dots, a typo), which is otherwise invisible to debug.
      if (!user.email) return "/woadmin/login?error=no_email";
      const row = await findActiveUserByEmail(user.email);
      if (!row) return `/woadmin/login?error=not_found&email=${encodeURIComponent(user.email)}`;
      if (!row.is_admin && !row.is_volunteer) {
        return `/woadmin/login?error=no_role&email=${encodeURIComponent(user.email)}`;
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user?.email) {
        const row = await findActiveUserByEmail(user.email);
        if (row) {
          token.userId = row.id;
          token.isAdmin = row.is_admin;
          token.isVolunteer = row.is_volunteer;
          token.name = row.name;
        }
      }
      return token;
    },
    async session({ session, token }) {
      session.userId = token.userId ?? 0;
      session.isAdmin = !!token.isAdmin;
      session.isVolunteer = !!token.isVolunteer;
      if (token.name && session.user) session.user.name = token.name;
      return session;
    },
  },
};
