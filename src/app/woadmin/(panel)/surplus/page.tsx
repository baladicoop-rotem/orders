import Link from "next/link";
import { sql } from "@/lib/db";
import { listRounds } from "@/lib/rounds";
import { listSurplus, surplusMessage } from "@/lib/purchasing";
import { formatPickupDate } from "@/lib/format";
import SurplusManager from "@/components/admin/SurplusManager";
import CopyButton from "@/components/admin/CopyButton";

export const dynamic = "force-dynamic";

export default async function SurplusPage({ searchParams }: { searchParams: { all?: string } }) {
  const all = searchParams.all === "1";
  const [rows, products, rounds] = await Promise.all([
    listSurplus(all),
    sql`SELECT id, name_he FROM products`,
    listRounds(12),
  ]);
  const message = surplusMessage(rows);
  return (
    <main className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">עודפים</h1>
        <div className="flex gap-2 items-center">
          <CopyButton text={message} label="העתקת הודעה לקבוצה" />
          <Link href={all ? "/woadmin/surplus" : "/woadmin/surplus?all=1"} className="text-sm text-green-800 underline">
            {all ? "רק עודפים שנותרו" : "כולל עודפים שנגמרו"}
          </Link>
        </div>
      </div>
      <SurplusManager
        rows={rows}
        products={products
          .map((p) => ({ id: p.id as number, name: p.name_he as string }))
          .sort((a, b) => a.name.localeCompare(b.name, "he"))}
        rounds={rounds.map((r) => ({ id: r.id, name: formatPickupDate(r.pickupDate) }))}
      />
    </main>
  );
}
