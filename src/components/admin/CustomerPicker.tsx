"use client";

// Search-as-you-type customer picker (name, any phone, any email).
import { useEffect, useState } from "react";
import { inputCls } from "./ui";

export type CustomerHit = { id: number; name: string; phone: string; email: string; status: string; is_duty_participant: boolean };

export default function CustomerPicker({ onPick }: { onPick: (c: CustomerHit) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CustomerHit[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return setHits([]);
    const t = setTimeout(async () => {
      const res = await fetch(`/api/admin/customers/search?q=${encodeURIComponent(q)}`);
      const data = await res.json().catch(() => ({ customers: [] }));
      setHits(data.customers || []);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div>
      <input
        autoFocus
        placeholder="חיפוש לקוח לפי שם, טלפון או מייל"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className={inputCls}
      />
      {hits.length > 0 && (
        <ul className="border border-stone-200 rounded-lg mt-1 bg-white divide-y max-h-60 overflow-auto">
          {hits.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c)} className="w-full text-right px-3 py-1.5 hover:bg-stone-50 text-sm">
                {c.name} <span className="text-stone-500" dir="ltr">{c.phone}</span>
                {c.status !== "active" && <span className="text-xs text-stone-400"> ({c.status === "pending" ? "חדש" : "לא פעיל"})</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

