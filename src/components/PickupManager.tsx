"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PickupPoint, RoundType } from "@/lib/types";

const input = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm w-full";

function PointForm({
  initial,
  roundTypes,
  defaultRoundTypeId,
  onDone,
}: {
  initial?: PickupPoint;
  roundTypes: RoundType[];
  defaultRoundTypeId?: number;
  onDone: () => void;
}) {
  const [f, setF] = useState({
    name: initial?.name || "",
    neighborhood: initial?.neighborhood || "",
    contact_name: initial?.contact_name || "",
    address: initial?.address || "",
    phone: initial?.phone || "",
    pickup_hours: initial?.pickup_hours || "החל מהשעה 19:00",
    instructions: initial?.instructions || "",
  });
  const [roundTypeId, setRoundTypeId] = useState(
    String(initial?.round_type_id || defaultRoundTypeId || roundTypes[0]?.id || "")
  );
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });

  async function save() {
    if (!f.name.trim()) return;
    setBusy(true);
    await fetch(initial ? `/api/admin/pickup-points/${initial.id}` : "/api/admin/pickup-points", {
      method: initial ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...f, round_type_id: Number(roundTypeId) }),
    });
    setBusy(false);
    onDone();
  }

  const fields: [keyof typeof f, string][] = [
    ["name", "שם הנקודה"],
    ["neighborhood", "שכונה"],
    ["contact_name", "איש/אשת קשר"],
    ["address", "כתובת"],
    ["phone", "טלפון"],
    ["pickup_hours", "שעות איסוף"],
    ["instructions", "הנחיות מיוחדות"],
  ];

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 grid gap-2 sm:grid-cols-2">
      <div>
        <label className="text-xs text-stone-500">סבב</label>
        <select value={roundTypeId} onChange={(e) => setRoundTypeId(e.target.value)} className={input}>
          {roundTypes.map((r) => (
            <option key={r.id} value={r.id}>{r.name_he}</option>
          ))}
        </select>
      </div>
      {fields.map(([k, label]) => (
        <div key={k} className={k === "instructions" ? "sm:col-span-2" : ""}>
          <label className="text-xs text-stone-500">{label}</label>
          <input value={f[k]} onChange={set(k)} className={input} />
        </div>
      ))}
      <div className="flex gap-2 sm:col-span-2">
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
    </div>
  );
}

export default function PickupManager({ points, roundTypes }: { points: PickupPoint[]; roundTypes: RoundType[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [addingForRound, setAddingForRound] = useState<number | undefined>(undefined);

  const done = () => {
    setEditing(null);
    setAdding(false);
    router.refresh();
  };

  async function toggleActive(p: PickupPoint) {
    await fetch(`/api/admin/pickup-points/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !p.is_active }),
    });
    router.refresh();
  }

  return (
    <main>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">נקודות איסוף</h1>
        <button
          onClick={() => { setAdding(true); setAddingForRound(undefined); setEditing(null); }}
          className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm"
        >
          + נקודה חדשה
        </button>
      </div>

      {adding && (
        <div className="mb-4">
          <PointForm roundTypes={roundTypes} defaultRoundTypeId={addingForRound} onDone={done} />
        </div>
      )}

      {roundTypes.map((rt) => {
        const roundPoints = points.filter((p) => p.round_type_id === rt.id);
        return (
          <section key={rt.id} className="mb-8">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-bold border-b border-stone-300 pb-1 flex-1">{rt.name_he}</h2>
              <button
                onClick={() => { setAdding(true); setAddingForRound(rt.id); setEditing(null); }}
                className="text-green-700 hover:underline text-sm mr-2"
              >
                + נקודה ב{rt.name_he}
              </button>
            </div>
            {!roundPoints.length && <p className="text-stone-400 text-sm mb-3">אין נקודות איסוף בסבב זה</p>}
            <ul className="space-y-3">
              {roundPoints.map((p) =>
                editing === p.id ? (
                  <li key={p.id}>
                    <PointForm initial={p} roundTypes={roundTypes} onDone={done} />
                  </li>
                ) : (
                  <li
                    key={p.id}
                    className={`bg-white border border-stone-200 rounded-xl p-4 flex items-start justify-between gap-3 ${
                      !p.is_active ? "opacity-50" : ""
                    }`}
                  >
                    <div>
                      <div className="font-bold">{p.neighborhood}</div>
                      <div className="text-sm text-stone-600">
                        אצל {p.contact_name} · {p.address} · {p.phone}
                      </div>
                      <div className="text-sm text-stone-500">{p.pickup_hours}</div>
                      {p.instructions && <div className="text-sm text-stone-500">{p.instructions}</div>}
                    </div>
                    <div className="flex gap-2 items-center shrink-0">
                      <button
                        onClick={() => toggleActive(p)}
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          p.is_active ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-500"
                        }`}
                      >
                        {p.is_active ? "פעילה" : "לא פעילה"}
                      </button>
                      <button
                        onClick={() => { setEditing(p.id); setAdding(false); }}
                        className="text-green-700 hover:underline text-sm"
                      >
                        עריכה
                      </button>
                    </div>
                  </li>
                )
              )}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
