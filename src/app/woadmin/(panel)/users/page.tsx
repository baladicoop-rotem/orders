import { sql } from "@/lib/db";
import UsersManager, { type UserRow } from "@/components/admin/UsersManager";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const users = await sql`
    SELECT id, name, phone, email, login_method, is_active FROM users
    WHERE is_admin = TRUE ORDER BY is_active DESC, sort_order, id`;
  return <UsersManager users={users as UserRow[]} />;
}
