"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, btnSecondary } from "./ui";

export default function RegisterSurplusButton({ roundId, count }: { roundId: number; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  return (
    <span className="flex items-center gap-2">
      <button
        className={btnSecondary}
        disabled={busy || !count}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await api<{ changed: number }>("POST", `/api/admin/rounds/${roundId}/surplus`);
            setMsg(r.changed ? `עודכנו ${r.changed} פריטים ברשימת העודפים` : "רשימת העודפים כבר מעודכנת");
            router.refresh();
          } catch (e) {
            setMsg((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        רישום העודפים ({count}) ברשימה
      </button>
      {msg && <span className="text-sm text-stone-600">{msg}</span>}
    </span>
  );
}
