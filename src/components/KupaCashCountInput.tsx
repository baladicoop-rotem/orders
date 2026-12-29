"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatPrice } from "@/lib/types";

export default function KupaCashCountInput({
  deliveryDate,
  amount,
  isAdmin,
}: {
  deliveryDate: string;
  amount: number;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(amount ? String(amount) : "");
  const [busy, setBusy] = useState(false);

  if (!isAdmin) {
    return <p className="text-lg font-bold">{formatPrice(amount)}</p>;
  }

  async function commit() {
    const num = Number(value) || 0;
    if (num === amount) {
      setValue(amount ? String(amount) : "");
      return;
    }
    setBusy(true);
    await fetch("/api/admin/kupa-cash-count", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delivery_date: deliveryDate, amount: num }),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="flex items-center gap-1">
      <input
        type="number"
        min="0"
        step="0.5"
        value={value}
        disabled={busy}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        placeholder="0"
        className="w-24 border border-stone-300 rounded px-1.5 py-0.5 text-lg font-bold"
      />
      <span className="text-lg font-bold">₪</span>
    </div>
  );
}
