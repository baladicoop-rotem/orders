"use client";

// One place for every change to an order (spec 4.2): lines, quantities,
// notes, surcharge waiver. The totals shown are a preview with the same
// rules as the server (orderTotals); the server recomputes on save and keeps
// the ledger charge in sync. Also used for manual orders (no orderId yet).
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { orderTotals, type SurchargeRule } from "@/lib/domain";
import { formatPrice } from "@/lib/format";
import CustomerPicker, { type CustomerHit } from "./CustomerPicker";
import { api, btnDanger, btnPrimary, btnSecondary, card, inputCls, labelCls } from "./ui";

export type EditorLine = {
  id?: number;
  productId: number | null;
  surplusItemId: number | null;
  name: string;
  unitPrice: number;
  quantity: number;
  suppliedQuantity: number | null;
};

type Product = { id: number; name: string; price: number; isAvailable: boolean };
type Surplus = { id: number; name: string; price: number; remaining: number };
export default function OrderEditor({
  orderId,
  roundId,
  locked,
  initialLines,
  products,
  surplus,
  notes: initialNotes,
  surchargeWaived: initialWaived,
  waiveReason: initialReason,
  dutyParticipant,
  rule,
}: {
  orderId: number | null;
  roundId: number;
  locked: boolean;
  initialLines: EditorLine[];
  products: Product[];
  surplus: Surplus[];
  notes: string;
  surchargeWaived: boolean;
  waiveReason: string;
  dutyParticipant: boolean | null;
  rule: SurchargeRule;
}) {
  const router = useRouter();
  const [lines, setLines] = useState<EditorLine[]>(initialLines);
  const [notes, setNotes] = useState(initialNotes);
  const [waived, setWaived] = useState(initialWaived);
  const [reason, setReason] = useState(initialReason);
  const [customer, setCustomer] = useState<CustomerHit | null>(null);
  const [participant, setParticipant] = useState<boolean>(dutyParticipant ?? false);
  const [add, setAdd] = useState("");
  const [addQty, setAddQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const totals = useMemo(
    () =>
      orderTotals(
        lines.map((l) => ({ unitPrice: l.unitPrice, quantity: l.quantity, suppliedQuantity: l.suppliedQuantity })),
        { isParticipant: participant, waived },
        rule,
      ),
    [lines, participant, waived, rule],
  );

  function addLine() {
    if (!add) return;
    const [kind, idStr] = add.split(":");
    const id = Number(idStr);
    if (kind === "s") {
      const s = surplus.find((x) => x.id === id);
      if (!s) return;
      setLines([...lines, { productId: null, surplusItemId: id, name: `${s.name} (עודף)`, unitPrice: s.price, quantity: addQty, suppliedQuantity: null }]);
    } else {
      const p = products.find((x) => x.id === id);
      if (!p) return;
      const existing = lines.findIndex((l) => !l.id && l.productId === id && !l.surplusItemId);
      if (existing >= 0) {
        setLines(lines.map((l, i) => (i === existing ? { ...l, quantity: l.quantity + addQty } : l)));
      } else {
        setLines([...lines, { productId: id, surplusItemId: null, name: p.name, unitPrice: p.price, quantity: addQty, suppliedQuantity: null }]);
      }
    }
    setAdd("");
    setAddQty(1);
  }

  async function save() {
    setBusy(true);
    setMsg("");
    setError("");
    const payload = lines.map((l) => ({
      id: l.id,
      productId: l.id ? undefined : l.productId,
      surplusItemId: l.id ? undefined : l.surplusItemId,
      quantity: l.quantity,
    }));
    try {
      if (orderId) {
        await api("PATCH", `/api/admin/orders/${orderId}`, {
          lines: payload,
          notes,
          surchargeWaived: waived,
          waiveReason: reason,
        });
        setMsg("נשמר");
        router.refresh();
      } else {
        if (!customer) throw new Error("יש לבחור לקוח");
        const res = await api<{ id: number }>("POST", "/api/admin/orders", {
          roundId,
          customerId: customer.id,
          lines: payload,
          notes,
        });
        router.push(`/woadmin/orders/${res.id}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!orderId || !confirm("למחוק את ההזמנה? גם החיוב בחשבון הלקוח יבוטל.")) return;
    try {
      await api("DELETE", `/api/admin/orders/${orderId}`);
      router.push(`/woadmin/orders?round=${roundId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    }
  }

  async function resend() {
    setMsg("");
    setError("");
    try {
      await api("POST", `/api/admin/orders/${orderId}/email`);
      setMsg("מייל האישור נשלח");
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    }
  }

  return (
    <div className="space-y-4">
      {!orderId && (
        <section className={card}>
          <h2 className="font-bold mb-2">לקוח</h2>
          {customer ? (
            <div className="flex items-center gap-3">
              <span>
                {customer.name} <span dir="ltr" className="text-stone-500">{customer.phone}</span>
              </span>
              <button type="button" onClick={() => setCustomer(null)} className="text-sm text-green-700 underline">
                החלפה
              </button>
              {customer.is_duty_participant && <span className="text-xs text-stone-500">משתתף/ת בתורנות</span>}
            </div>
          ) : (
            <CustomerPicker
              onPick={(c) => {
                setCustomer(c);
                setParticipant(Boolean(c.is_duty_participant));
              }}
            />
          )}
        </section>
      )}

      <section className={card}>
        <h2 className="font-bold mb-2">פריטים</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-right text-stone-500 border-b">
              <th className="py-1">מוצר</th>
              <th className="py-1">מחיר</th>
              <th className="py-1">כמות</th>
              <th className="py-1">סופק</th>
              <th className="py-1">סה״כ</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id ?? `new-${i}`} className="border-b last:border-0">
                <td className="py-1">{l.name}</td>
                <td className="py-1">{formatPrice(l.unitPrice)}</td>
                <td className="py-1">
                  <input
                    type="number"
                    min={1}
                    disabled={locked}
                    value={l.quantity}
                    onChange={(e) =>
                      setLines(lines.map((x, j) => (j === i ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x)))
                    }
                    className={`${inputCls} w-20`}
                  />
                </td>
                <td className="py-1 text-xs">
                  {l.suppliedQuantity == null ? "—" : <span className="text-red-700">{l.suppliedQuantity}</span>}
                </td>
                <td className="py-1">{formatPrice(l.unitPrice * l.quantity)}</td>
                <td className="py-1">
                  {!locked && (
                    <button
                      type="button"
                      onClick={() => setLines(lines.filter((_, j) => j !== i))}
                      className="text-red-600 text-xs hover:underline"
                    >
                      הסרה
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!locked && (
          <div className="flex gap-2 mt-2 flex-wrap">
            <select value={add} onChange={(e) => setAdd(e.target.value)} className={`${inputCls} w-auto max-w-xs`}>
              <option value="">+ הוספת מוצר</option>
              {surplus.length > 0 && (
                <optgroup label="עודפים">
                  {surplus.map((s) => (
                    <option key={`s${s.id}`} value={`s:${s.id}`}>
                      {s.name} · {formatPrice(s.price)} (נשארו {s.remaining})
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="מוצרים">
                {products.map((p) => (
                  <option key={p.id} value={`p:${p.id}`}>
                    {p.name} · {formatPrice(p.price)}
                    {p.isAvailable ? "" : " (לא זמין)"}
                  </option>
                ))}
              </optgroup>
            </select>
            <input
              type="number"
              min={1}
              value={addQty}
              onChange={(e) => setAddQty(Math.max(1, Number(e.target.value) || 1))}
              className={`${inputCls} w-20`}
            />
            <button type="button" onClick={addLine} disabled={!add} className={btnSecondary}>
              הוספה
            </button>
          </div>
        )}
        <div className="border-t mt-3 pt-2 text-sm space-y-0.5 max-w-xs">
          <div className="flex justify-between">
            <span>סכום מוצרים</span>
            <span>{formatPrice(totals.itemsTotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>תוספת{participant ? " (משתתף/ת)" : ""}</span>
            <span>{formatPrice(totals.surcharge)}</span>
          </div>
          <div className="flex justify-between font-bold">
            <span>סכום ההזמנה</span>
            <span>{formatPrice(totals.total)}</span>
          </div>
          {totals.shortageCredit > 0 && (
            <div className="flex justify-between text-red-700">
              <span>זיכוי חוסרים</span>
              <span>{formatPrice(totals.shortageCredit)}</span>
            </div>
          )}
        </div>
      </section>

      <section className={`${card} grid gap-3 sm:grid-cols-2`}>
        <div className="sm:col-span-2">
          <label className={labelCls}>הערות</label>
          <textarea rows={2} disabled={locked} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
        </div>
        {orderId && (
          <div className="sm:col-span-2 flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" disabled={locked} checked={waived} onChange={(e) => setWaived(e.target.checked)} />
              ויתור על התוספת
            </label>
            {waived && (
              <input
                placeholder="סיבה (חובה)"
                disabled={locked}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={`${inputCls} w-64`}
              />
            )}
          </div>
        )}
      </section>

      <div className="flex gap-2 items-center flex-wrap">
        {!locked && (
          <button onClick={save} disabled={busy} className={btnPrimary}>
            {busy ? "שומר..." : orderId ? "שמירת השינויים" : "יצירת ההזמנה"}
          </button>
        )}
        {orderId && (
          <button onClick={resend} className={btnSecondary}>
            שליחה חוזרת של מייל אישור
          </button>
        )}
        {orderId && !locked && (
          <button onClick={remove} className={`${btnDanger} mr-auto`}>
            מחיקת ההזמנה
          </button>
        )}
        {msg && <span className="text-green-700 text-sm">{msg}</span>}
        {error && <span className="text-red-700 text-sm">{error}</span>}
      </div>
    </div>
  );
}
