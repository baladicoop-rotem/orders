// Display helpers shared by the storefront, "החשבון שלי" and the emails.
// Safe to import from client components (no server imports).
// Times are always shown in Israel time, whatever the server's timezone.

export { formatPrice } from "./types";

const TZ = "Asia/Jerusalem";

/** "dd.mm.yy" for a Date, read in the given timezone. Every date on screen uses this. */
function ddmmyy(d: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${get("day")}.${get("month")}.${get("year")}`;
}

/** "יום חמישי 07.01.27" for a "YYYY-MM-DD" date. */
export function formatPickupDate(date: string): string {
  if (!date) return "";
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = d.toLocaleDateString("he-IL", { weekday: "long", timeZone: "UTC" });
  return `${weekday} ${ddmmyy(d, "UTC")}`;
}

/** "יום שלישי 05.01.27 בשעה 18:00" for a timestamp (ISO string). */
export function formatCloseTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const weekday = d.toLocaleDateString("he-IL", { weekday: "long", timeZone: TZ });
  const dm = ddmmyy(d, TZ);
  const hm = d.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
  return `${weekday} ${dm} בשעה ${hm}`;
}

/** "05.01.27" for a timestamp or date. */
export function formatDay(value: string): string {
  if (!value) return "";
  const d = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  return ddmmyy(d, value.length === 10 ? "UTC" : TZ);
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
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://orders-eosin-seven.vercel.app").replace(/\/$/, "");
}

/** A timestamp as the value of an <input type="datetime-local">, in Israel time. */
export function toIsraelInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

export const WEEKDAYS_HE = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

export const ROUND_STATUS_LABELS: Record<string, string> = {
  draft: "טיוטה",
  open: "פתוח להזמנות",
  closed: "סגור להזמנות",
  collected: "נאסף",
  locked: "עודכן ונעול",
};

export type WalletEntryType =
  | "supplier_payment"
  | "stock_purchase"
  | "deposit"
  | "repayment"
  | "expense"
  | "count_adjustment"
  | "opening";

export const WALLET_ENTRY_LABELS: Record<WalletEntryType | "customer_cash", string> = {
  customer_cash: "מזומן מלקוחות",
  supplier_payment: "תשלום לספק השבוע",
  stock_purchase: "תשלום לספק אחר (מלאי)",
  deposit: "הוספת כסף ע״י תורן/ית",
  repayment: "החזר לתורן/ית",
  expense: "הוצאה",
  count_adjustment: "ספירה בפועל",
  opening: "יתרת פתיחה",
};
