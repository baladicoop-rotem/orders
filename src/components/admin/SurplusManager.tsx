"use client";

// The surplus list (spec 4.11): carries over across rounds until sold or
// donated. Remaining is computed (quantity - sold - donated); selling
// happens through ordinary order lines, from the shop or a manual order.
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SurplusRow } from "@/lib/purchasing";
import { formatDay, formatPrice } from "@/lib/format";
import { api, btnPrimary, card, inputCls, labelCls } from "./ui";

type Opt = { id: number; name: string };

export default function SurplusManager({ rows, products, rounds }: { rows: SurplusRow[]; products: Opt[]; rounds: Opt[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState({ productId: "", quantity: "", roundId: rounds[0] ? String(rounds[0].id) : "", note: "" });

  async function run(fn: () => Promise<unknown>, done = "") {
    setBusy(true);
    setMsg("");
    try {
      await fn();
      setMsg(done);
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const patch = (id: number, body: Record<string, unknown>) => run(() => api("PATCH", `/api/admin/surplus/${id}`, body));

  return (
    <div className="space-y-3">
      {msg && <p className="text-sm bg-stone-100 rounded-lg px-3 py-2">{msg}</p>}
      <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-stone-500">
            <tr>
              <th className="text-right p-2">מוצר</th>
              <th className="text-right p-2">מסבב</th>
              <th className="text-right p-2">כמות</th>
              <th className="text-right p-2">נמכר</th>
              <th className="text-right p-2">נתרם</th>
              <th className="text-right p-2">נותר</th>
              <th className="text-right p-2">בחנות</th>
              <th className="text-right p-2">הערה</th>
              <th className="p-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={`border-t border-stone-100 ${r.remaining <= 0 ? "text-stone-400" : ""}`}>
                <td className="p-2">{r.name} <span className="text-xs text-stone-500">{formatPrice(r.price)}</span></td>
                <td className="p-2">{formatDay(r.pickupDate)}</td>
                <td className="p-2">
                  <input type="number" min={r.sold + r.donated} defaultValue={r.quantity} disabled={busy}
                    className="border border-stone-300 rounded px-1 py-0.5 w-16"
                    onBlur={(e) => Number(e.target.value) !== r.quantity && patch(r.id, { quantity: Number(e.target.value) })} />
                </td>
                <td className="p-2">{r.sold}</td>
                <td className="p-2">{r.donated}</td>
                <td className="p-2 font-semibold">{r.remaining}</td>
                <td className="p-2">
                  <input type="checkbox" checked={r.showInShop} disabled={busy} onChange={(e) => patch(r.id, { showInShop: e.target.checked })} />
                </td>
                <td className="p-2">
                  <input defaultValue={r.note} disabled={busy} className="border border-stone-300 rounded px-1 py-0.5 w-32"
                    onBlur={(e) => e.target.value !== r.note && patch(r.id, { note: e.target.value })} />
                </td>
                <td className="p-2 whitespace-nowrap space-x-2 space-x-reverse">
                  {r.remaining > 0 && (
                    <button className="text-xs text-green-800 underline" disabled={busy}
                      onClick={() => confirm(`לסמן ${r.remaining} כנתרם?`) && patch(r.id, { donate: r.remaining })}>
                      נתרם
                    </button>
                  )}
                  {r.sold === 0 && (
                    <button className="text-xs text-red-700 underline" disabled={busy}
                      onClick={() => confirm("למחוק את העודף?") && run(() => api("DELETE", `/api/admin/surplus/${r.id}`))}>
                      מחיקה
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-3 text-sm text-stone-500">אין עודפים.</p>}
      </div>

      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold">הוספת עודף ידנית</h2>
        <div className="flex flex-wrap gap-2 items-end">
          <label className="block"><span className={labelCls}>מוצר</span>
            <select className={inputCls} value={add.productId} onChange={(e) => setAdd({ ...add, productId: e.target.value })}>
              <option value="">בחירה…</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="block"><span className={labelCls}>כמות</span>
            <input className={`${inputCls} w-20`} type="number" min={1} value={add.quantity} onChange={(e) => setAdd({ ...add, quantity: e.target.value })} />
          </label>
          <label className="block"><span className={labelCls}>מסבב</span>
            <select className={inputCls} value={add.roundId} onChange={(e) => setAdd({ ...add, roundId: e.target.value })}>
              {rounds.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          <label className="block flex-1 min-w-40"><span className={labelCls}>הערה</span>
            <input className={inputCls} value={add.note} onChange={(e) => setAdd({ ...add, note: e.target.value })} />
          </label>
          <button className={btnPrimary} disabled={busy || !add.productId || !add.quantity}
            onClick={() => run(async () => {
              await api("POST", "/api/admin/surplus", { ...add, productId: Number(add.productId), roundId: Number(add.roundId), quantity: Number(add.quantity) });
              setAdd({ ...add, productId: "", quantity: "", note: "" });
            }, "נוסף")}>
            הוספה
          </button>
        </div>
      </section>
      <p className="text-xs text-stone-500">
        עודף שמסומן &quot;בחנות&quot; מוצג בחנות בכמות מוגבלת, גם בסבבים הבאים, עד שנמכר או נתרם.
      </p>
    </div>
  );
}
