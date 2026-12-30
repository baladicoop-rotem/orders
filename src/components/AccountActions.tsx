"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startEditing, writeCart, type CartItem } from "@/lib/cart";

/** Loads the open round's order into the cart and goes to the shop to change it. */
export function EditOrderButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function edit() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/account/order");
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "שגיאה בטעינת ההזמנה");
      setBusy(false);
      return;
    }
    const items: CartItem[] = data.items.map((i: CartItem) => ({ ...i, maxQty: null }));
    startEditing(items, { orderNumber: data.orderNumber, notes: data.notes });
    router.push("/");
  }

  return (
    <>
      <button
        onClick={edit}
        disabled={busy}
        className="bg-basil-700 hover:bg-basil-800 text-paper-light rounded-lg px-4 py-2 disabled:opacity-50"
      >
        עריכת ההזמנה
      </button>
      {error && <p className="text-tomato-700 text-sm w-full">{error}</p>}
    </>
  );
}

export function CancelOrderButton({ orderNumber }: { orderNumber: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function cancel() {
    if (!confirm(`לבטל את הזמנה מס' ${orderNumber}?`)) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/account/order", { method: "DELETE" });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error || "הביטול נכשל");
      return;
    }
    writeCart([], null);
    router.refresh();
  }

  return (
    <>
      <button
        onClick={cancel}
        disabled={busy}
        className="border border-tomato-400 text-tomato-700 rounded-lg px-4 py-2 hover:bg-tomato-100 disabled:opacity-50"
      >
        ביטול ההזמנה
      </button>
      {error && <p className="text-tomato-700 text-sm w-full">{error}</p>}
    </>
  );
}

export function AccountLogoutButton() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        await fetch("/api/account/logout", { method: "POST" });
        writeCart([], null);
        router.refresh();
      }}
      className="text-basil-700 text-sm underline"
    >
      יציאה
    </button>
  );
}
