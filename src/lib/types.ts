// Small shared helpers. Domain types live next to their queries
// (src/lib/shop.ts, src/lib/orders.ts, src/lib/rounds.ts), display helpers in
// src/lib/format.ts.

export type Category = {
  id: number;
  name_he: string;
  sort_order: number;
  is_active: boolean;
  image_url: string | null;
  description: string;
};

export function formatPrice(n: number | string): string {
  const num = typeof n === "string" ? parseFloat(n) : n;
  const rounded = Math.round(num * 100) / 100;
  return `${rounded % 1 === 0 ? rounded : rounded.toFixed(2)} ₪`;
}

// The Neon driver returns Postgres DATE columns as JS Date objects. Use this
// wherever a DATE needs to become "YYYY-MM-DD" (not for timestamps: give
// formatDay the full ISO string so it converts to Israel time).
export function dateKey(d: unknown): string {
  // The Neon driver parses a DATE as local midnight, so read the local
  // calendar fields: toISOString() would shift it a day back east of UTC.
  if (d instanceof Date) {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  return String(d).slice(0, 10);
}
