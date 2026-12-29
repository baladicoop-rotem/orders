// Display helpers shared by the storefront, "החשבון שלי" and the emails.
// Safe to import from client components (no server imports).
// Times are always shown in Israel time, whatever the server's timezone.

export { formatPrice } from "./types";

const TZ = "Asia/Jerusalem";

/** "יום חמישי 07.01" for a "YYYY-MM-DD" date. */
export function formatPickupDate(date: string): string {
  if (!date) return "";
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = d.toLocaleDateString("he-IL", { weekday: "long", timeZone: "UTC" });
  const dm = d.toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).replace("/", ".");
  return `${weekday} ${dm}`;
}

/** "יום שלישי 05.01 בשעה 18:00" for a timestamp (ISO string). */
export function formatCloseTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const weekday = d.toLocaleDateString("he-IL", { weekday: "long", timeZone: TZ });
  const dm = d.toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit", timeZone: TZ }).replace("/", ".");
  const hm = d.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
  return `${weekday} ${dm} בשעה ${hm}`;
}

/** "05.01.2027" for a timestamp or date. */
export function formatDay(value: string): string {
  if (!value) return "";
  const d = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  return d
    .toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ })
    .replace(/\//g, ".");
}

export const TRANSACTION_LABELS: Record<string, string> = {
  order_charge: "חיוב הזמנה",
  shortage_credit: "זיכוי חוסר",
  payment: "תשלום",
  discount: "הנחה",
  wallet_deposit: "כסף שהוספת לארנק",
  wallet_repayment: "החזר מהארנק",
  manual: "תיקון",
  opening_balance: "יתרת פתיחה",
};

/** Customer-facing site origin, for links in emails. */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://baladi-orders.vercel.app").replace(/\/$/, "");
}
