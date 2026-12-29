"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function OrderNotesEditor({
  orderId,
  notes,
  isAdmin,
}: {
  orderId: number;
  notes: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!isAdmin) {
    if (!notes) return null;
    return (
      <section className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4">
        <h2 className="font-bold mb-1">הערות הלקוח/ה</h2>
        <p className="whitespace-pre-line">{notes}</p>
      </section>
    );
  }

  function cancel() {
    setValue(notes || "");
    setError("");
    setEditing(false);
  }

  async function save() {
    setError("");
    setBusy(true);
    const res = await fetch(`/api/admin/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes: value.trim() }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "עדכון ההערה נכשל");
      return;
    }
    setEditing(false);
    router.refresh();
  }

  return (
    <section className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4">
      <h2 className="font-bold mb-1">הערות הלקוח/ה</h2>
      {editing ? (
        <>
          <textarea
            value={value}
            onChange={(e) => setValue(e.target.value)}
            rows={3}
            className="w-full border border-amber-300 rounded-lg px-2 py-1.5 text-sm bg-white"
            autoFocus
          />
          <div className="flex gap-2 mt-2">
            <button
              onClick={save}
              disabled={busy}
              className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
            >
              {busy ? "שומר..." : "שמירה"}
            </button>
            <button onClick={cancel} disabled={busy} className="text-sm text-stone-500 hover:underline">
              ביטול
            </button>
          </div>
          {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
        </>
      ) : notes ? (
        <>
          <p className="whitespace-pre-line">{notes}</p>
          <button onClick={() => setEditing(true)} className="text-sm text-green-700 hover:underline mt-1">
            עריכה
          </button>
        </>
      ) : (
        <button onClick={() => setEditing(true)} className="text-sm text-green-700 hover:underline">
          + הוספת הערה
        </button>
      )}
    </section>
  );
}
