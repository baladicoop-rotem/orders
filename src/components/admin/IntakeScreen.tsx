"use client";

// Pickup-day cash intake (spec 4.4), built for a phone: one card per order
// with what to collect, and "paid"/"discount" fields. The new balance updates
// while typing. Saving again overwrites, never doubles.
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { IntakeRow } from "@/lib/accounts";
import { formatPrice } from "@/lib/format";
import { api, btnPrimary, inputCls } from "./ui";

const n = (s: string) => (s.trim() === "" ? 0 : Number(s) || 0);
const r2 = (x: number) => Math.round(x * 100) / 100;

export default function IntakeScreen({ rows, saveUrl, locked }: { rows: IntakeRow[]; saveUrl: string; locked: boolean }) {
  const router = useRouter();
  const init = () =>
    Object.fromEntries(rows.map((r) => [r.orderId, { paid: r.paid ? String(r.paid) : "", discount: r.discount ? String(r.discount) : "" }]));
  const [vals, setVals] = useState<Record<number, { paid: string; discount: string }>>(init);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const dirty = rows.some((r) => n(vals[r.orderId].paid) !== r.paid || n(vals[r.orderId].discount) !== r.discount);
  const cash = useMemo(() => r2(rows.reduce((s, r) => s + n(vals[r.orderId].paid), 0)), [rows, vals]);
  const shown = rows.filter((r) => !q.trim() || r.name.includes(q.trim()) || r.phone.replace(/\D/g, "").includes(q.replace(/\D/g, "") || "~"));

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      const entries = rows
        .filter((r) => n(vals[r.orderId].paid) !== r.paid || n(vals[r.orderId].discount) !== r.discount)
        .map((r) => ({ orderId: r.orderId, paid: n(vals[r.orderId].paid), discount: n(vals[r.orderId].discount) }));
      await api("PUT", saveUrl, { entries });
      setMsg("נשמר");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 pb-20">
      <input className={inputCls} placeholder="חיפוש לפי שם או טלפון" value={q} onChange={(e) => setQ(e.target.value)} />
      {shown.map((r) => {
        const v = vals[r.orderId];
        const after = r2(r.prevBalance - r.orderNet + n(v.paid) + n(v.discount));
        return (
          <div key={r.orderId} className="bg-white rounded-xl border border-stone-200 p-3 space-y-2">
            <div className="flex justify-between items-baseline gap-2">
              <span className="font-semibold">{r.name}</span>
              <span className="text-xs text-stone-500">#{r.orderNumber}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div><div className="text-xs text-stone-500">הזמנה</div>{formatPrice(r.orderNet)}</div>
              <div>
                <div className="text-xs text-stone-500">יתרה קודמת</div>
                <span className={r.prevBalance < 0 ? "text-red-700" : r.prevBalance > 0 ? "text-green-700" : ""} dir="ltr">{formatPrice(r.prevBalance)}</span>
              </div>
              <div><div className="text-xs text-stone-500">לתשלום</div><b>{formatPrice(r.due)}</b></div>
            </div>
            <div className="grid grid-cols-3 gap-2 items-end">
              <label className="block">
                <span className="text-xs text-stone-500">שולם</span>
                <input className={inputCls} inputMode="decimal" dir="ltr" disabled={locked} value={v.paid}
                  onChange={(e) => setVals((p) => ({ ...p, [r.orderId]: { ...v, paid: e.target.value } }))} />
              </label>
              <label className="block">
                <span className="text-xs text-stone-500">הנחה</span>
                <input className={inputCls} inputMode="decimal" dir="ltr" disabled={locked} value={v.discount}
                  onChange={(e) => setVals((p) => ({ ...p, [r.orderId]: { ...v, discount: e.target.value } }))} />
              </label>
              <div className="text-sm">
                <div className="text-xs text-stone-500">יתרה חדשה</div>
                <span className={after < 0 ? "text-red-700 font-semibold" : after > 0 ? "text-green-700" : ""} dir="ltr">{formatPrice(after)}</span>
              </div>
            </div>
            {!locked && !v.paid && r.due > 0 && (
              <button className="text-xs text-green-800 underline" onClick={() => setVals((p) => ({ ...p, [r.orderId]: { ...v, paid: String(r.due) } }))}>
                שילם/ה {formatPrice(r.due)} בדיוק
              </button>
            )}
          </div>
        );
      })}
      {!rows.length && <p className="text-stone-500">אין הזמנות בסבב.</p>}
      <div className="fixed bottom-0 inset-x-0 bg-white border-t border-stone-200 p-3 flex items-center justify-between gap-2 no-print">
        <span className="text-sm">מזומן שנקלט: <b>{formatPrice(cash)}</b></span>
        {msg && <span className="text-sm text-stone-600">{msg}</span>}
        {!locked && <button className={btnPrimary} disabled={busy || !dirty} onClick={save}>שמירה</button>}
      </div>
    </div>
  );
}
