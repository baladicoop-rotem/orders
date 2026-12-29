import { sql } from "@/lib/db";
import { User } from "@/lib/types";
import UsersManager from "@/components/UsersManager";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const users = (await sql`SELECT * FROM users ORDER BY sort_order, id`) as User[];
  return <UsersManager users={users} />;
}
