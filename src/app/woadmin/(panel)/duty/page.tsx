// Duty roster periods (spec 4.5): list and create.
import Link from "next/link";
import { listPeriods, suggestPeriod } from "@/lib/roster";
import { formatDay } from "@/lib/format";
import { CreatePeriodForm } from "@/components/admin/DutyPeriodForms";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { draft: "בעבודה", published: "פורסם", ended: "הסתיים" };

export default async function DutyPage() {
  const [periods, suggestion] = await Promise.all([listPeriods(), suggestPeriod()]);
  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">תורנויות</h1>
      {periods.length > 0 && (
        <ul className="bg-white rounded-xl border border-stone-200 divide-y divide-stone-100">
          {periods.map((p) => (
            <li key={p.id}>
              <Link href={`/woadmin/duty/${p.id}`} className="flex justify-between items-center p-3 hover:bg-stone-50">
                <span>
                  <span className="font-medium">{p.name}</span>
                  <span className="text-sm text-stone-500"> · {formatDay(p.startsOn)}–{formatDay(p.endsOn)}</span>
                </span>
                <span className="text-sm text-stone-600">
                  {STATUS[p.status] || p.status} · {p.filled}/{p.total} משובצים
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <CreatePeriodForm initial={suggestion} />
    </main>
  );
}
