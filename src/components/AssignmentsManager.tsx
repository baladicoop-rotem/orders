"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { User } from "@/lib/types";

export type PickupPointRow = { id: number; name: string; volunteer_id: number | null };
export type HomeDeliveryRow = {
  id: number;
  order_number: number;
  customer_name: string;
  phone: string;
  delivery_address: string;
  volunteer_id: number | null;
};

const select = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white min-w-[160px]";

function VolunteerSelect({
  value,
  volunteers,
  onSave,
  disabled,
}: {
  value: number | null;
  volunteers: User[];
  onSave: (volunteerId: number | null) => Promise<void>;
  disabled?: boolean;
}) {
  const [val, setVal] = useState(String(value ?? ""));
  const [busy, setBusy] = useState(false);

  if (disabled) {
    return <span className={select + " inline-block bg-stone-50"}>{volunteers.find((v) => v.id === value)?.name || "לא משובץ"}</span>;
  }

  async function change(next: string) {
    setVal(next);
    setBusy(true);
    await onSave(next ? Number(next) : null);
    setBusy(false);
  }

  // Sorted alphabetically for the dropdown — the incoming prop order is
  // sort_order (an admin-configurable manual order), not name order.
  const sortedVolunteers = [...volunteers].sort((a, b) => a.name.localeCompare(b.name, "he"));

  return (
    <select
      value={val}
      disabled={busy}
      onChange={(e) => change(e.target.value)}
      className={select}
    >
      <option value="">לא משובץ</option>
      {sortedVolunteers.map((v) => (
        <option key={v.id} value={v.id}>{v.name}</option>
      ))}
    </select>
  );
}

export default function AssignmentsManager({
  deliveryDate,
  pickupPoints,
  homeDeliveries,
  volunteers,
  isAdmin,
}: {
  deliveryDate: string;
  pickupPoints: PickupPointRow[];
  homeDeliveries: HomeDeliveryRow[];
  volunteers: User[];
  isAdmin: boolean;
}) {
  const router = useRouter();

  async function savePickupAssignment(pickupPointId: number, volunteerId: number | null) {
    await fetch("/api/admin/pickup-assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delivery_date: deliveryDate, pickup_point_id: pickupPointId, volunteer_id: volunteerId }),
    });
    router.refresh();
  }

  async function saveOrderVolunteer(orderId: number, volunteerId: number | null) {
    await fetch(`/api/admin/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ volunteerId }),
    });
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-xl font-bold mb-3 border-b-2 border-green-700 pb-1">נקודות איסוף</h2>
        {pickupPoints.length ? (
          <ul className="space-y-2">
            {pickupPoints.map((p) => (
              <li
                key={p.id}
                className="bg-white border border-stone-200 rounded-lg px-3 py-2 flex items-center gap-3 text-sm"
              >
                <span className="flex-1 font-medium">{p.name}</span>
                <VolunteerSelect
                  value={p.volunteer_id}
                  volunteers={volunteers}
                  onSave={(volunteerId) => savePickupAssignment(p.id, volunteerId)}
                  disabled={!isAdmin}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-stone-400">אין נקודות איסוף פעילות</p>
        )}
      </section>

      <section>
        <h2 className="text-xl font-bold mb-3 border-b-2 border-green-700 pb-1">
          משלוחים עד הבית ({homeDeliveries.length})
        </h2>
        {homeDeliveries.length ? (
          <ul className="space-y-2">
            {homeDeliveries.map((o) => (
              <li
                key={o.id}
                className="bg-white border border-stone-200 rounded-lg px-3 py-2 flex items-center gap-3 text-sm flex-wrap"
              >
                <span className="font-semibold w-12">{o.order_number}</span>
                <span className="flex-1 min-w-[140px]">{o.customer_name}</span>
                <span className="text-stone-500 flex-1 min-w-[180px]">{o.delivery_address}</span>
                <span className="text-stone-500" dir="ltr">{o.phone}</span>
                <VolunteerSelect
                  value={o.volunteer_id}
                  volunteers={volunteers}
                  onSave={(volunteerId) => saveOrderVolunteer(o.id, volunteerId)}
                  disabled={!isAdmin}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-stone-400">אין משלוחים עד הבית בסבב זה</p>
        )}
      </section>
    </div>
  );
}
