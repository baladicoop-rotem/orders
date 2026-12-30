"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, btnDanger, btnPrimary, btnSecondary } from "./ui";

const ACTIONS: Record<string, { action: string; label: string; confirm?: string; primary?: boolean }[]> = {
  draft: [{ action: "open", label: "פתיחה עכשיו", primary: true }],
  open: [{ action: "close", label: "סגירה עכשיו" }],
  closed: [
    { action: "open", label: "פתיחה מחדש" },
    { action: "collected", label: "סימון כנאסף" },
    {
      action: "lock",
      label: "הסבב עודכן — נעילה",
      confirm: "לנעול את הסבב? אחרי הנעילה אי אפשר לשנות הזמנות, חוסרים ותשלומים שלו, ותיקונים נעשים רק בתנועה ידנית בכרטיס הלקוח.",
    },
  ],
  collected: [
    {
      action: "lock",
      label: "הסבב עודכן — נעילה",
      primary: true,
      confirm: "לנעול את הסבב? אחרי הנעילה אי אפשר לשנות הזמנות, חוסרים ותשלומים שלו, ותיקונים נעשים רק בתנועה ידנית בכרטיס הלקוח.",
    },
  ],
  locked: [],
};

export default function RoundActions({ roundId, status, canDelete }: { roundId: number; status: string; canDelete: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(fn: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError("");
    try {
      await fn();
      if (after) after();
      else router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {(ACTIONS[status] || []).map((a) => (
        <button
          key={a.action}
          disabled={busy}
          onClick={() => {
            if (a.confirm && !confirm(a.confirm)) return;
            run(() => api("PATCH", `/api/admin/rounds/${roundId}`, { action: a.action }));
          }}
          className={a.primary ? btnPrimary : btnSecondary}
        >
          {a.label}
        </button>
      ))}
      {canDelete && (
        <button
          disabled={busy}
          onClick={() => {
            if (!confirm("למחוק את הסבב?")) return;
            run(
              () => api("DELETE", `/api/admin/rounds/${roundId}`),
              () => router.push("/woadmin/rounds"),
            );
          }}
          className={btnDanger}
        >
          מחיקת הסבב
        </button>
      )}
      {error && <span className="text-red-700 text-sm">{error}</span>}
    </div>
  );
}
