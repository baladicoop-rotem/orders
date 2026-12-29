export type Product = {
  id: number;
  name_he: string;
  name_ar: string;
  price: number;
  category_id: number | null;
  image_url: string | null;
  max_qty: number;
  is_available: boolean;
  supplier_id: number | null;
  sort_order: number;
  has_packaging_deduction: boolean;
  short_name_he: string;
  description: string;
};

export type Category = {
  id: number;
  name_he: string;
  sort_order: number;
  is_active: boolean;
  image_url: string | null;
  description: string;
};

export type Supplier = {
  id: number;
  name: string;
  name_ar: string;
  phone: string;
  sort_order: number;
  is_active: boolean;
};

export type PickupPoint = {
  id: number;
  name: string;
  neighborhood: string;
  contact_name: string;
  address: string;
  phone: string;
  pickup_hours: string;
  instructions: string;
  round_type_id: number;
  is_active: boolean;
};

export type RoundType = {
  id: number;
  slug: string;
  name_he: string;
  ordering_open: boolean;
  next_delivery_date: string | null;
  closed_message: string;
  intro_text: string;
  allow_home_delivery: boolean;
};

export type User = {
  id: number;
  name: string;
  phone: string;
  email: string;
  is_admin: boolean;
  is_volunteer: boolean;
  sort_order: number;
  is_active: boolean;
};

export type CashTransferEntityType =
  | "volunteer"
  | "customers"
  | "kupa"
  | "supplier"
  | "packaging"
  | "other_expense";

export const CASH_TRANSFER_TYPE_LABELS: Record<CashTransferEntityType, string> = {
  volunteer: "מתנדב/ת",
  customers: "מזמינים",
  kupa: "קופה",
  supplier: "ספק",
  packaging: "אריזות",
  other_expense: "הוצאות שונות",
};

// Resolved display label for one side of a transfer — the concrete
// volunteer/supplier name when the type has one, otherwise the generic
// entity label (קופה, מזמינים, אריזות, הוצאות שונות).
export function cashTransferSideLabel(
  type: CashTransferEntityType,
  volunteerName: string | null,
  supplierName: string | null
): string {
  if (type === "volunteer") return volunteerName || CASH_TRANSFER_TYPE_LABELS.volunteer;
  if (type === "supplier") return supplierName || CASH_TRANSFER_TYPE_LABELS.supplier;
  return CASH_TRANSFER_TYPE_LABELS[type];
}

export type CashTransfer = {
  id: number;
  delivery_date: string;
  from_type: CashTransferEntityType;
  from_volunteer_id: number | null;
  from_volunteer_name: string | null;
  from_supplier_id: number | null;
  from_supplier_name: string | null;
  to_type: CashTransferEntityType;
  to_volunteer_id: number | null;
  to_volunteer_name: string | null;
  to_supplier_id: number | null;
  to_supplier_name: string | null;
  amount: number;
  notes: string;
  is_auto_filled: boolean;
};

export type CartItem = {
  productId: number;
  name: string;
  price: number;
  maxQty: number;
  qty: number;
};

export type OrderItem = {
  id: number;
  order_id: number;
  product_id: number | null;
  product_name_he: string;
  product_name_ar: string;
  supplier: string;
  supplier_id: number | null;
  unit_price: number;
  packaging_deduction: number;
  quantity: number;
};

export type Order = {
  id: number;
  order_number: number;
  customer_id: number | null;
  customer_name: string;
  phone: string;
  email: string;
  pickup_point_id: number | null;
  is_home_delivery: boolean;
  delivery_address: string;
  notes: string;
  total_amount: number;
  volunteer_id: number | null;
  round_type_id: number;
  delivery_date: string | null;
  confirmation_sent_at: string | null;
  reminder_sent_at: string | null;
  created_at: string;
};

export function formatPrice(n: number | string): string {
  const num = typeof n === "string" ? parseFloat(n) : n;
  return `${num % 1 === 0 ? num : num.toFixed(2)} ₪`;
}

export function formatDateHe(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// e.g. "יום שלישי" — derived from the actual date rather than assuming the
// regular round's Thursday, since Tel Aviv (and any future round) can fall
// on any weekday.
export function formatWeekdayHe(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("he-IL", { weekday: "long" });
}

const AR_WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

// e.g. "الثلاثاء" — for supplier-facing WhatsApp texts (buildSupplierWhatsAppText),
// same date-driven reasoning as formatWeekdayHe above.
export function formatWeekdayAr(iso: string | null): string {
  if (!iso) return "";
  return AR_WEEKDAYS[new Date(iso).getDay()];
}

// e.g. "יום שלישי 12.08.2026 (תל אביב)" — the shared label shown for a
// delivery_date in admin date-selector dropdowns/headers. Only tags the
// round when it isn't the regular one, since that's the default the admin
// otherwise assumes.
export function roundDateLabel(iso: string, roundSlug: string): string {
  const base = `${formatWeekdayHe(iso)} ${formatDateHe(iso)}`;
  return roundSlug && roundSlug !== "regular" ? `${base} (תל אביב)` : base;
}

// The Neon driver returns Postgres DATE columns as JS Date objects, not
// strings — String(dateObject) gives a non-ISO, non-roundtrippable format.
// Use this wherever a delivery_date needs to become a plain "YYYY-MM-DD"
// (e.g. a <select> option's value), not just display text.
export function dateKey(d: unknown): string {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

// Remembers the last round/date picked via RoundDateSelect (set client-side
// as a cookie there) so switching admin pages via the nav bar keeps showing
// the same round instead of resetting to the newest one every time.
export const ROUND_DATE_COOKIE = "woadmin_round_date";

// Shared by every admin page's `?date=` resolution: an explicit ?date= wins,
// then the remembered cookie value, then the newest round — but only if that
// candidate is actually one of the round's available dates (or "all", for
// the two pages that support it), so a stale/foreign cookie value never
// produces a blank or invalid selection.
export function resolveRoundDateParam(
  requestedDate: string | undefined,
  cookieDate: string | undefined,
  dates: { delivery_date: unknown }[],
  opts: { allowAll?: boolean } = {}
): string {
  const candidate = requestedDate || cookieDate;
  if (candidate === "all" && opts.allowAll) return "all";
  if (candidate && dates.some((d) => dateKey(d.delivery_date) === candidate)) return candidate;
  return dates[0] ? dateKey(dates[0].delivery_date) : "";
}

// Next Thursday (or today if today is Thursday)
export function nextThursday(from = new Date()): string {
  const d = new Date(from);
  const day = d.getDay(); // Thursday = 4
  const diff = (4 - day + 7) % 7;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}
