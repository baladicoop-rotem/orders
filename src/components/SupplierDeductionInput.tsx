"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatPrice } from "@/lib/types";

export default function SupplierDeductionInput({
  deliveryDate,
  supplierName,
  amount,
  notes,
  autoAmount = 0,
}: {
  deliveryDate: string;
  supplierName: string;
  amount: number;
  notes: string;
  autoAmount?: number;
}) {
  const router = useRouter();
  const [value, setValue] = useState(amount ? String(amount) : "");
  const [notesValue, setNotesValue] = useState(notes);
  const [busy, setBusy] = useState(false);

  async function commit() {
    const num = Number(value) || 0;
    if (num === amount && notesValue === notes) {
      setValue(amount ? String(amount) : "");
      return;
    }
    setBusy(true);
    await fetch("/api/admin/supplier-deductions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        delivery_date: deliveryDate,
        supplier_name: supplierName,
        amount: num,
        notes: notesValue.trim(),
      }),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <span className="flex items-center gap-1 text-xs text-stone-500 flex-wrap">
      {autoAmount > 0 && <span>קיזוז אריזות אוטומטי: {formatPrice(autoAmount)} ·</span>}
      קיזוז/תוספת נוספים (שלילי = תוספת):
      <input
        type="number"
        step="0.5"
        value={value}
        disabled={busy}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        placeholder="0"
        className="w-16 border border-stone-300 rounded px-1 py-0.5 text-xs text-left"
      />
      ₪
      <input
        type="text"
        value={notesValue}
        disabled={busy}
        onChange={(e) => setNotesValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        placeholder="הערה (למשל: החזר, תקלה בהובלה)"
        className="border border-stone-300 rounded px-1 py-0.5 text-xs w-48"
      />
    </span>
  );
}
