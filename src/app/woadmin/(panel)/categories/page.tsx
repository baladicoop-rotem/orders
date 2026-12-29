import { sql } from "@/lib/db";
import { Category } from "@/lib/types";
import CategoriesManager from "@/components/CategoriesManager";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const categories = (await sql`SELECT * FROM categories ORDER BY sort_order, id`) as Category[];
  return <CategoriesManager categories={categories} />;
}
