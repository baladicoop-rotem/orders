import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

export type SessionRole = { userId: number; isAdmin: boolean; isVolunteer: boolean };

export async function getSessionRole(): Promise<SessionRole | null> {
  const session = await getServerSession(authOptions);
  if (!session) return null;
  return { userId: session.userId, isAdmin: session.isAdmin, isVolunteer: session.isVolunteer };
}
