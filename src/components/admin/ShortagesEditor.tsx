"use client";

// Shortages (spec 4.4): per product, how many were actually supplied to each
// order. The credit (missing x unit price, plus the surcharge difference if
// the order drops below the threshold) is computed on the server.
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ShortageGroup } from "@/lib/accounts";
import { formatPrice } from "@/lib/format";
import { api, btnPrimary, btnSecondary } from "./ui";

export default function ShortagesEditor({ groups, saveUrl, locked }: { groups: ShortageGroup[]; saveUrl: string; locked: boolean }) {
  const router = useRouter();
  const initial = Object.fromEntries(groups.flatMap((g) => g.lines.map((l) => [l.itemId, l.suppliedQuantity ?? l.quantity])));
  const [vals, setVals] = useState<Record<number, number>>(initial);
  const [q, setQ] = useState("");
  const [onlyShort, setOnlyShort] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const all = groups.flatMap((g) => g.lines);
  const changed = all.filter((l) => vals[l.itemId] !== (l.suppliedQuantity ?? l.quantity));
  const credit = groups.reduce((s, g) => s + g.lines.reduce((t, l) => t + (l.quantity - vals[l.itemId]) * g.unitPrice, 0), 0);

  const setGroup = (g: ShortageGroup, f: (q: number) => number) =>
    setVals((p) => ({ ...p, ...Object.fromEntries(g.lines.map((l) => [l.itemId, f(l.quantity)])) }));

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      await api("PUT", saveUrl, {
        entries: changed.map((l) => ({ itemId: l.itemId, suppliedQuantity: vals[l.itemId] >= l.quantity ? null : vals[l.itemId] })),
      });
      setMsg("נשמר והחשבונות עודכנו");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const shown = groups.filter(
    (g) => (!q.trim() || g.name.includes(q.trim()) || g.supplier.includes(q.trim())) &&
      (!onlyShort || g.lines.some((l) => vals[l.itemId] < l.quantity)),
  );

  return (
    <div className="space-y-3 pb-20">
      <div className="flex gap-3 items-center flex-wrap">
        <input className="border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white w-56" placeholder="חיפוש מוצר או ספק" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="text-sm flex items-center gap-1">
          <input type="checkbox" checked={onlyShort} onChange={(e) => setOnlyShort(e.target.checked)} /> רק מוצרים עם חוסר
        </label>
      </div>
      {shown.map((g) => {
        const ordered = g.lines.reduce((s, l) => s + l.quantity, 0);
        const supplied = g.lines.reduce((s, l) => s + vals[l.itemId], 0);
        return (
          <section key={g.key} className="bg-white rounded-xl border border-stone-200 p-3">
            <div className="flex justify-between items-center flex-wrap gap-2 mb-2">
              <div>
                <span className="font-semibold">{g.name}</span>
                <span className="text-xs text-stone-500"> · {g.supplier} · {formatPrice(g.unitPrice)}</span>
                <span className={`text-sm mr-2 ${supplied < ordered ? "text-red-700" : "text-stone-500"}`}>סופק {supplied} מתוך {ordered}</span>
              </div>
              {!locked && (
                <div className="flex gap-2">
                  <button className={btnSecondary} onClick={() => setGroup(g, () => 0)}>לא סופק בכלל</button>
                  <button className={btnSecondary} onClick={() => setGroup(g, (x) => x)}>סופק במלואו</button>
                </div>
              )}
            </div>
            <table className="w-full text-sm">
              <tbody>
                {g.lines.map((l) => (
                  <tr key={l.itemId} className="border-t border-stone-100">
                    <td className="py-1">{l.customerName} <span className="text-xs text-stone-400">#{l.orderNumber}</span></td>
                    <td className="py-1 text-stone-500">הוזמן {l.quantity}</td>
                    <td className="py-1">
                      סופק{" "}
                      <input type="number" min={0} max={l.quantity} disabled={locked} value={vals[l.itemId]}
                        onChange={(e) => setVals((p) => ({ ...p, [l.itemId]: Math.max(0, Math.min(l.quantity, Math.trunc(Number(e.target.value) || 0))) }))}
                        className={`border rounded px-1 py-0.5 w-16 ${vals[l.itemId] < l.quantity ? "border-red-400 bg-red-50" : "border-stone-300"}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
      {!groups.length && <p className="text-stone-500">אין פריטים בסבב.</p>}
      <div className="fixed bottom-0 inset-x-0 bg-white border-t border-stone-200 p-3 flex items-center justify-between gap-2 no-print">
        <span className="text-sm">סך זיכויי חוסר (לפני הפרשי תוספת): <b>{formatPrice(Math.round(credit * 100) / 100)}</b></span>
        {msg && <span className="text-sm text-stone-600">{msg}</span>}
        {!locked && <button className={btnPrimary} disabled={busy || !changed.length} onClick={save}>שמירה ({changed.length})</button>}
      </div>
    </div>
  );
}
