import Link from "next/link";
import { sql } from "@/lib/db";
import { defaultRoundId, listRounds } from "@/lib/rounds";
import RoundSelect from "@/components/admin/RoundSelect";

export const dynamic = "force-dynamic";

// "Who ordered what": a round's lines grouped by product (with ctrl-F in
// the browser for "who ordered X").
export default async function ItemsReportPage({ searchParams }: { searchParams: { round?: string } }) {
  const rounds = await listRounds();
  const roundId = Number(searchParams.round) || (await defaultRoundId());
  const rows = roundId
    ? await sql`
        SELECT i.product_name_he, i.supplier_name, i.source, i.quantity, i.supplied_quantity,
               o.id AS order_id, o.order_number, o.customer_name
        FROM order_items i JOIN orders o ON o.id = i.order_id
        WHERE o.round_id = ${roundId}
        ORDER BY i.supplier_name, i.product_name_he, o.customer_name`
    : [];
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = `${r.product_name_he}${r.source === "surplus" ? " (עודף)" : ""}`;
    groups.set(key, [...(groups.get(key) || []), r]);
  }
  const sorted = Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], "he"));

  return (
    <main className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">מי הזמין מה</h1>
        {rounds.length > 0 && <RoundSelect rounds={rounds} value={roundId} basePath="/woadmin/orders/items" />}
      </div>
      {!sorted.length && <p className="text-stone-500">אין פריטים בסבב.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {sorted.map(([name, lines]) => (
          <section key={name} className="bg-white rounded-xl border border-stone-200 p-3">
            <h2 className="font-bold">
              {name} <span className="text-stone-500 font-normal">· {lines.reduce((s, l) => s + (l.quantity as number), 0)}</span>
            </h2>
            <ul className="text-sm mt-1">
              {lines.map((l, i) => (
                <li key={i}>
                  <Link href={`/woadmin/orders/${l.order_id}`} className="hover:underline">
                    {l.customer_name as string}
                  </Link>{" "}
                  × {l.quantity as number}
                  {l.supplied_quantity != null && <span className="text-red-700"> (סופקו {l.supplied_quantity as number})</span>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
