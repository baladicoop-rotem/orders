"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Supplier } from "@/lib/types";

const input = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm w-full";

function SupplierForm({ initial, onDone }: { initial?: Supplier; onDone: () => void }) {
  const [name, setName] = useState(initial?.name || "");
  const [nameAr, setNameAr] = useState(initial?.name_ar || "");
  const [phone, setPhone] = useState(initial?.phone || "");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    await fetch(initial ? `/api/admin/suppliers/${initial.id}` : "/api/admin/suppliers", {
      method: initial ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), name_ar: nameAr.trim(), phone: phone.trim() }),
    });
    setBusy(false);
    onDone();
  }

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 flex gap-2 items-end flex-wrap">
      <div className="flex-1 min-w-[200px]">
        <label className="text-xs text-stone-500">שם הספק/משפחה</label>
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </div>
      <div className="flex-1 min-w-[200px]">
        <label className="text-xs text-stone-500">שם בערבית (אופציונלי)</label>
        <input value={nameAr} onChange={(e) => setNameAr(e.target.value)} dir="rtl" className={input} />
      </div>
      <div className="w-40">
        <label className="text-xs text-stone-500">טלפון</label>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" className={input} />
      </div>
      <button
        onClick={save}
        disabled={busy}
        className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
      >
        שמירה
      </button>
      <button onClick={onDone} className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm">
        ביטול
      </button>
    </div>
  );
}

export default function SuppliersManager({ suppliers }: { suppliers: Supplier[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const done = () => {
    setEditing(null);
    setAdding(false);
    router.refresh();
  };

  async function toggleActive(s: Supplier) {
    await fetch(`/api/admin/suppliers/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !s.is_active }),
    });
    router.refresh();
  }

  return (
    <main>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">ספקים</h1>
        <button
          onClick={() => { setAdding(true); setEditing(null); }}
          className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm"
        >
          + ספק חדש
        </button>
      </div>

      {adding && (
        <div className="mb-4">
          <SupplierForm onDone={done} />
        </div>
      )}

      <ul className="space-y-2">
        {suppliers.map((s) =>
          editing === s.id ? (
            <li key={s.id}>
              <SupplierForm initial={s} onDone={done} />
            </li>
          ) : (
            <li
              key={s.id}
              className={`bg-white border border-stone-200 rounded-lg px-3 py-2 flex items-center gap-3 text-sm ${
                !s.is_active ? "opacity-50" : ""
              }`}
            >
              <span className="flex-1">
                <span className="font-medium block">{s.name}</span>
                {s.name_ar && <span className="text-xs text-stone-500 block" dir="rtl">{s.name_ar}</span>}
              </span>
              {s.phone && (
                <span className="text-stone-500" dir="ltr">{s.phone}</span>
              )}
              <button
                onClick={() => toggleActive(s)}
                className={`rounded-full px-2 py-0.5 text-xs ${
                  s.is_active ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-500"
                }`}
              >
                {s.is_active ? "פעיל" : "לא פעיל"}
              </button>
              <button
                onClick={() => { setEditing(s.id); setAdding(false); }}
                className="text-green-700 hover:underline"
              >
                עריכה
              </button>
            </li>
          )
        )}
        {!suppliers.length && <p className="text-stone-400">אין ספקים עדיין</p>}
      </ul>
    </main>
  );
}
