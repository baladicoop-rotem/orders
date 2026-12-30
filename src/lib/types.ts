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

// The Neon driver returns Postgres DATE columns as JS Date objects (UTC
// midnight). Use this wherever a date needs to become "YYYY-MM-DD".
export function dateKey(d: unknown): string {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}
