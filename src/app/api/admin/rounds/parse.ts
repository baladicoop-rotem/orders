import type { RoundDraft } from "@/lib/rounds";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Validates a round form body (times are Israel-local "YYYY-MM-DDTHH:MM"). */
export function parseRoundBody(b: Record<string, unknown>): RoundDraft | { error: string } {
  const pickupDate = String(b.pickupDate || "");
  if (!DATE.test(pickupDate)) return { error: "תאריך איסוף לא תקין" };
  const opensAt = String(b.opensAt || "");
  if (opensAt && !LOCAL.test(opensAt)) return { error: "מועד פתיחה לא תקין" };
  const suppliers = Array.isArray(b.suppliers) ? b.suppliers : [];
  const parsed: RoundDraft["suppliers"] = [];
  for (const s of suppliers as Record<string, unknown>[]) {
    const supplierId = Number(s.supplierId);
    const closesAt = String(s.closesAt || "");
    if (!supplierId || !LOCAL.test(closesAt)) return { error: "מועד סגירה לא תקין לספק" };
    if (closesAt.slice(0, 10) > pickupDate) return { error: "מועד הסגירה מאוחר מתאריך האיסוף" };
    parsed.push({ supplierId, closesAt });
  }
  if (!parsed.length) return { error: "יש לבחור לפחות ספק שבוע אחד" };
  return {
    pickupDate,
    pickupHours: String(b.pickupHours || "").trim(),
    weekNote: String(b.weekNote || "").trim(),
    whatsappGroupLink: String(b.whatsappGroupLink || "").trim(),
    opensAt,
    suppliers: parsed,
  };
}
