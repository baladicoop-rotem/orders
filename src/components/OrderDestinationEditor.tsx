"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PickupPoint } from "@/lib/types";

const input = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm w-full";

export default function OrderDestinationEditor({
  orderId,
  isHomeDelivery,
  deliveryAddress,
  pickupPointId,
  pickupPoints,
  allowHomeDelivery,
  isAdmin,
}: {
  orderId: number;
  isHomeDelivery: boolean;
  deliveryAddress: string;
  pickupPointId: number | null;
  pickupPoints: PickupPoint[];
  allowHomeDelivery: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [destination, setDestination] = useState<string>(
    isHomeDelivery ? "delivery" : pickupPointId !== null ? String(pickupPointId) : ""
  );
  const [address, setAddress] = useState(deliveryAddress || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!isAdmin) return null;

  const unchanged = isHomeDelivery
    ? destination === "delivery" && address.trim() === (deliveryAddress || "")
    : destination === String(pickupPointId);

  async function save() {
    setError("");
    if (destination === "delivery" && !address.trim()) {
      setError("יש למלא כתובת למשלוח");
      return;
    }
    if (!destination) {
      setError("יש לבחור יעד");
      return;
    }
    setBusy(true);
    const body =
      destination === "delivery"
        ? { isHomeDelivery: true, deliveryAddress: address.trim() }
        : { isHomeDelivery: false, pickupPointId: Number(destination) };
    const res = await fetch(`/api/admin/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "עדכון היעד נכשל");
      return;
    }
    router.refresh();
  }

  return (
    <div className="mt-3 border-t border-stone-100 pt-3">
      <label className="text-xs text-stone-500 block mb-1">שינוי יעד ההזמנה</label>
      <div className="space-y-1 mb-2">
        {pickupPoints.map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`dest-${orderId}`}
              value={p.id}
              checked={destination === String(p.id)}
              onChange={(e) => setDestination(e.target.value)}
            />
            {p.neighborhood}
          </label>
        ))}
        {allowHomeDelivery && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`dest-${orderId}`}
              value="delivery"
              checked={destination === "delivery"}
              onChange={(e) => setDestination(e.target.value)}
            />
            משלוח עד הבית
          </label>
        )}
      </div>
      {destination === "delivery" && (
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="כתובת למשלוח"
          className={`${input} mb-2`}
        />
      )}
      <button
        onClick={save}
        disabled={busy || unchanged}
        className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
      >
        {busy ? "שומר..." : "עדכון יעד"}
      </button>
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}
