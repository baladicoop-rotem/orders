import { sql } from "@/lib/db";
import { Supplier } from "@/lib/types";
import SuppliersManager from "@/components/SuppliersManager";

export const dynamic = "force-dynamic";

export default async function SuppliersPage() {
  const suppliers = (await sql`SELECT * FROM suppliers ORDER BY sort_order, id`) as Supplier[];
  return <SuppliersManager suppliers={suppliers} />;
}
