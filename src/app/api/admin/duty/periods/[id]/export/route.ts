// The duty board as CSV, one row per week.
import { NextRequest } from "next/server";
import { csvResponse } from "@/lib/csv";
import { getBoard, type BoardSlot } from "@/lib/roster";
import { formatDay } from "@/lib/format";

export const dynamic = "force-dynamic";

const who = (s: BoardSlot | null) =>
  s?.name ? `${s.name}${s.partnerName ? ` + ${s.partnerName}` : ""}${s.isTentative ? "?" : ""}` : "";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const weeks = await getBoard(id);
  return csvResponse(
    `duty-${id}.csv`,
    ["תאריך", "ספק", "מוביל/ה", "מארח/ת", "הערה"],
    weeks.map((w) => [
      formatDay(w.pickupDate),
      w.suppliers.map((s) => s.name + (s.altName ? ` (${s.altName})` : "")).join(" / "),
      who(w.slots.transport),
      who(w.slots.host),
      [w.weekNote, w.slots.transport?.note, w.slots.host?.note].filter(Boolean).join(" · "),
    ]),
  );
}
