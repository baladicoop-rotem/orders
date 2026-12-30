"use client";

// The action side of the customer card (spec 4.3): extra contacts, ledger
// entries, statement by email/WhatsApp, merging a duplicate.
import { useState } from "react";
import { useRouter } from "next/navigation";
import CustomerPicker, { type CustomerHit } from "./CustomerPicker";
import { api, btnDanger, btnPrimary, btnSecondary, card, inputCls, labelCls } from "./ui";

type Contact = { id: number; kind: string; value: string };

export default function CustomerAccountPanel({
  customerId,
  customerName,
  contacts,
  hasEmail,
  whatsappHref,
}: {
  customerId: number;
  customerName: string;
  contacts: Contact[];
  hasEmail: boolean;
  whatsappHref: string | null;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState("phone");
  const [value, setValue] = useState("");
  const [tType, setTType] = useState("payment");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [mergeFrom, setMergeFrom] = useState<CustomerHit | null>(null);

  async function run(fn: () => Promise<unknown>, done: string) {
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
  const base = `/api/admin/customers/${customerId}`;

  return (
    <div className="space-y-3">
      {msg && <p className="text-sm bg-stone-100 rounded-lg px-3 py-2">{msg}</p>}

      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold">טלפונים ומיילים נוספים</h2>
        {contacts.length ? (
          <ul className="text-sm space-y-1">
            {contacts.map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                <span className="text-stone-500">{c.kind === "phone" ? "טלפון" : "מייל"}:</span>
                <span dir="ltr">{c.value}</span>
                <button className="text-red-700 text-xs hover:underline" disabled={busy}
                  onClick={() => run(() => api("DELETE", `${base}/contacts?contactId=${c.id}`), "הוסר")}>
                  הסרה
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">אין.</p>
        )}
        <div className="flex gap-2 items-center">
          <select className="border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="phone">טלפון</option>
            <option value="email">מייל</option>
          </select>
          <input className={`${inputCls} w-56`} dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} />
          <button className={btnSecondary} disabled={busy || !value.trim()}
            onClick={() => run(async () => { await api("POST", `${base}/contacts`, { kind, value }); setValue(""); }, "נוסף")}>
            הוספה
          </button>
        </div>
      </section>

      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold">רישום תנועה</h2>
        <p className="text-xs text-stone-500">
          תשלום שלא ביום האיסוף, הנחה, או תיקון ידני (+/−). תיקון ידני הוא הדרך היחידה לתקן סבב נעול.
        </p>
        <div className="flex flex-wrap gap-2 items-end">
          <label className="block"><span className={labelCls}>סוג</span>
            <select className={inputCls} value={tType} onChange={(e) => setTType(e.target.value)}>
              <option value="payment">תשלום</option>
              <option value="discount">הנחה</option>
              <option value="manual">תיקון ידני</option>
            </select>
          </label>
          <label className="block"><span className={labelCls}>סכום (₪){tType === "manual" ? ", שלילי = חיוב" : ""}</span>
            <input className={`${inputCls} w-28`} dir="ltr" type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="block flex-1 min-w-48"><span className={labelCls}>הערה{tType === "payment" ? " (לא חובה)" : ""}</span>
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button className={btnPrimary} disabled={busy || !amount}
            onClick={() => run(async () => {
              await api("POST", `${base}/transactions`, { type: tType, amount: Number(amount), note });
              setAmount(""); setNote("");
            }, "התנועה נרשמה")}>
            רישום
          </button>
        </div>
      </section>

      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold">שליחת מצב חשבון</h2>
        <div className="flex gap-2 flex-wrap">
          <button className={btnSecondary} disabled={busy || !hasEmail}
            onClick={() => run(() => api("POST", `${base}/statement`), "המייל נשלח")}>
            במייל{!hasEmail ? " (אין מייל)" : ""}
          </button>
          {whatsappHref && (
            <a href={whatsappHref} target="_blank" rel="noreferrer" className={btnSecondary}>בווטסאפ</a>
          )}
        </div>
      </section>

      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold">איחוד עם לקוח כפול</h2>
        <p className="text-xs text-stone-500">
          ההזמנות, התנועות והתורנויות של הלקוח הכפול יעברו ל{customerName}. הטלפון והמייל שלו יישמרו כפרטי קשר נוספים, והוא יסומן כלא פעיל.
        </p>
        {mergeFrom ? (
          <div className="flex items-center gap-2 flex-wrap text-sm">
            <span>לאחד את <b>{mergeFrom.name}</b> <span dir="ltr">{mergeFrom.phone}</span> לתוך {customerName}?</span>
            <button className={btnDanger} disabled={busy}
              onClick={() => run(async () => { await api("POST", `${base}/merge`, { fromId: mergeFrom.id }); setMergeFrom(null); }, "הלקוחות אוחדו")}>
              איחוד
            </button>
            <button className={btnSecondary} onClick={() => setMergeFrom(null)}>ביטול</button>
          </div>
        ) : (
          <CustomerPicker onPick={(c) => (c.id === customerId ? setMsg("זה אותו לקוח") : setMergeFrom(c))} />
        )}
      </section>
    </div>
  );
}
