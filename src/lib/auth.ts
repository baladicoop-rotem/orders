import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

// Admins only. Duty members are customers with a "החשבון שלי" session
// (src/lib/account.ts); their week-scoped access is checked by
// src/lib/duty.ts, not here.
export type AdminSession = { userId: number; name: string };

export async function getAdmin(): Promise<AdminSession | null> {
  const session = await getServerSession(authOptions);
  if (!session?.isAdmin) return null;
  return { userId: session.userId, name: session.user?.name || "" };
}

/** "admin:<name>", the created_by / recorded_by value for admin actions. */
export async function adminActor(): Promise<string> {
  const a = await getAdmin();
  return a ? `admin:${a.name || a.userId}` : "admin";
}
