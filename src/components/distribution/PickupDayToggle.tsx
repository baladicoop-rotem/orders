"use client";

// On the duty screens: move this week's pickup between Thursday (default) and
// Wednesday. POST /api/duty/rounds/[id]/pickup-day.
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function PickupDayToggle({ roundId, dow, disabled }: { roundId: number; dow: number; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const target = dow === 3 ? 4 : 3;
  const label = target === 3 ? "להעביר את האיסוף לרביעי" : "להחזיר את האיסוף לחמישי";
  if (dow !== 3 && dow !== 4) return null;
  return (
    <div className="text-sm flex items-center gap-2 flex-wrap">
      <button
        disabled={busy || disabled}
        className="border border-stone-300 rounded-lg px-3 py-1 bg-white hover:bg-stone-50 disabled:opacity-50"
        onClick={async () => {
          if (!confirm(`${label}? חשוב לעדכן גם את הקבוצה.`)) return;
          setBusy(true);
          setError("");
          const res = await fetch(`/api/duty/rounds/${roundId}/pickup-day`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dow: target }),
          });
          const j = await res.json().catch(() => ({}));
          setBusy(false);
          if (!res.ok) setError(j.error || "שגיאה");
          else router.refresh();
        }}
      >
        {label}
      </button>
      {error && <span className="text-red-700">{error}</span>}
    </div>
  );
}
