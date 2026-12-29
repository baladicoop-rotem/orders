"use client";

import { useRouter } from "next/navigation";
import { ROUND_DATE_COOKIE } from "@/lib/types";

// Shared by every admin page with a round/date picker (reports, assignments,
// labels, whatsapp-reminders, the orders list) — navigates immediately on
// change instead of requiring a separate "הצגה" submit button, and remembers
// the choice in a cookie so it carries over when navigating to another admin
// page via the nav bar (see resolveRoundDateParam in src/lib/types.ts).
export default function RoundDateSelect({
  value,
  options,
  basePath,
  className,
}: {
  value: string;
  options: { value: string; label: string }[];
  basePath: string;
  className?: string;
}) {
  const router = useRouter();
  return (
    <select
      value={value}
      onChange={(e) => {
        const next = e.target.value;
        document.cookie = `${ROUND_DATE_COOKIE}=${next}; path=/woadmin; max-age=${60 * 60 * 24 * 180}`;
        router.push(`${basePath}?date=${next}`);
      }}
      className={className || "border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white"}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
