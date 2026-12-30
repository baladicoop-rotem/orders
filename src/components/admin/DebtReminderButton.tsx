"use client";

import { useState } from "react";
import { api, btnPrimary } from "./ui";

export default function DebtReminderButton({ count }: { count: number }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function send() {
    if (!confirm(`לשלוח תזכורת חוב במייל ל-${count} לקוחות?`)) return;
    setBusy(true);
    try {
      const r = await api<{ sent: number; noEmail: number; failed: number }>("POST", "/api/admin/accounts/debt-reminders");
      setMsg(`נשלחו ${r.sent}${r.noEmail ? ` · ${r.noEmail} בלי מייל` : ""}${r.failed ? ` · ${r.failed} נכשלו` : ""}`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="flex items-center gap-2">
      <button className={btnPrimary} disabled={busy || !count} onClick={send}>תזכורת במייל לכל החייבים ({count})</button>
      {msg && <span className="text-sm text-stone-600">{msg}</span>}
    </span>
  );
}
