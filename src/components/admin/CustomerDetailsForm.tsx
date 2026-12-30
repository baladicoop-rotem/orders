"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, btnPrimary, card, inputCls, labelCls } from "./ui";

export type CustomerDetails = {
  id?: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  on_mailing_list: boolean;
  is_duty_participant: boolean;
  status: string;
};

const EMPTY: CustomerDetails = {
  name: "", phone: "", email: "", address: "", notes: "",
  on_mailing_list: true, is_duty_participant: false, status: "active",
};

// Create or edit a customer's own fields (spec 4.3).
export default function CustomerDetailsForm({ initial }: { initial?: CustomerDetails }) {
  const router = useRouter();
  const [c, setC] = useState<CustomerDetails>(initial || EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const set = <K extends keyof CustomerDetails>(k: K, v: CustomerDetails[K]) => setC((p) => ({ ...p, [k]: v }));

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      if (c.id) {
        await api("PATCH", `/api/admin/customers/${c.id}`, c);
        setMsg("נשמר");
        router.refresh();
      } else {
        const r = await api<{ id: number }>("POST", "/api/admin/customers", c);
        router.push(`/woadmin/customers/${r.id}`);
      }
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`${card} space-y-3`}>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block"><span className={labelCls}>שם</span>
          <input className={inputCls} value={c.name} onChange={(e) => set("name", e.target.value)} /></label>
        <label className="block"><span className={labelCls}>טלפון</span>
          <input className={inputCls} dir="ltr" value={c.phone} onChange={(e) => set("phone", e.target.value)} /></label>
        <label className="block"><span className={labelCls}>מייל</span>
          <input className={inputCls} dir="ltr" value={c.email} onChange={(e) => set("email", e.target.value)} /></label>
        <label className="block"><span className={labelCls}>כתובת</span>
          <input className={inputCls} value={c.address} onChange={(e) => set("address", e.target.value)} /></label>
      </div>
      <label className="block"><span className={labelCls}>הערות (פנימי)</span>
        <textarea className={inputCls} rows={2} value={c.notes} onChange={(e) => set("notes", e.target.value)} /></label>
      <div className="flex flex-wrap gap-4 text-sm items-center">
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={c.is_duty_participant} onChange={(e) => set("is_duty_participant", e.target.checked)} />
          משתתף/ת בתורנות (פטור מתוספת)
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={c.on_mailing_list} onChange={(e) => set("on_mailing_list", e.target.checked)} />
          ברשימת התפוצה
        </label>
        <label className="flex items-center gap-1">סטטוס:
          <select className="border border-stone-300 rounded-lg px-2 py-1 bg-white" value={c.status} onChange={(e) => set("status", e.target.value)}>
            <option value="active">פעיל</option>
            <option value="pending">ממתין לאישור</option>
            <option value="inactive">לא פעיל</option>
          </select>
        </label>
      </div>
      {c.id && initial?.is_duty_participant !== c.is_duty_participant && (
        <p className="text-xs text-stone-500">שינוי ההשתתפות בתורנות חל על הזמנות חדשות בלבד.</p>
      )}
      <div className="flex items-center gap-3">
        <button className={btnPrimary} disabled={busy} onClick={save}>{c.id ? "שמירה" : "יצירת לקוח"}</button>
        {msg && <span className="text-sm text-stone-600">{msg}</span>}
      </div>
    </div>
  );
}
