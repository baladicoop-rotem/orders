"use client";

// One "התורנויות שלי" action: sign up, release (with a confirm), or confirm.
import { useState } from "react";
import { useRouter } from "next/navigation";

const STYLE = {
  signup: "bg-basil-700 hover:bg-basil-800 text-white",
  confirm: "bg-basil-700 hover:bg-basil-800 text-white",
  release: "border border-tomato-600 text-tomato-700 hover:bg-tomato-100",
};

export default function DutyActionButton({
  action,
  slotId,
  label,
  ask,
}: {
  action: "signup" | "release" | "confirm";
  slotId: number;
  label: string;
  ask?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <span className="inline-flex flex-col items-start">
      <button
        disabled={busy}
        className={`${STYLE[action]} rounded-lg px-3 py-1 text-sm disabled:opacity-50`}
        onClick={async () => {
          if (ask && !confirm(ask)) return;
          setBusy(true);
          setError("");
          const res = await fetch("/api/account/duty", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action, slotId }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) setError(data.error || "שגיאה");
          else router.refresh();
          setBusy(false);
        }}
      >
        {label}
      </button>
      {error && <span className="text-tomato-700 text-xs mt-1">{error}</span>}
    </span>
  );
}
