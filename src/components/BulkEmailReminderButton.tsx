"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function BulkEmailReminderButton({ date, count }: { date: string; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function send() {
    if (!confirm(`לשלוח תזכורת במייל לכל ${count} ההזמנות בסבב זה?`)) return;
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/orders/bulk-reminder-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setMsg(`נשלחו ${data.sent} תזכורות${data.failed ? `, ${data.failed} נכשלו` : ""} ✓`);
      router.refresh();
    } else {
      setMsg(data.error || "השליחה נכשלה");
    }
  }

  return (
    <span className="flex items-center gap-2">
      <button
        onClick={send}
        disabled={busy || count === 0}
        className="bg-purple-700 hover:bg-purple-800 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
      >
        {busy ? "שולח..." : "שליחת תזכורת לכולם (מייל)"}
      </button>
      {msg && <span className="text-xs text-stone-600">{msg}</span>}
    </span>
  );
}
