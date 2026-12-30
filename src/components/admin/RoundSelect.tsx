"use client";

// Round picker for admin pages: navigates as soon as a round is chosen.
import { useRouter } from "next/navigation";
import { ROUND_STATUS_LABELS, formatPickupDate } from "@/lib/format";
import { inputCls } from "./ui";

export type RoundOption = { id: number; pickupDate: string; status: string; suppliers?: string };

export function roundLabel(r: RoundOption) {
  return `${formatPickupDate(r.pickupDate)}.${r.pickupDate.slice(2, 4)}${r.suppliers ? ` · ${r.suppliers}` : ""} · ${ROUND_STATUS_LABELS[r.status] || r.status}`;
}

export default function RoundSelect({
  rounds,
  value,
  basePath,
  param = "round",
}: {
  rounds: RoundOption[];
  value: number | null;
  basePath: string;
  param?: string;
}) {
  const router = useRouter();
  return (
    <select
      value={value ?? ""}
      onChange={(e) => router.push(`${basePath}${basePath.includes("?") ? "&" : "?"}${param}=${e.target.value}`)}
      className={`${inputCls} w-auto`}
    >
      {rounds.map((r) => (
        <option key={r.id} value={r.id}>
          {roundLabel(r)}
        </option>
      ))}
    </select>
  );
}
