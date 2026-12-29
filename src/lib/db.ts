import { neon, NeonQueryFunction } from "@neondatabase/serverless";

let _sql: NeonQueryFunction<false, false> | null = null;

function client(): NeonQueryFunction<false, false> {
  // Explicit no-store: Next.js's Data Cache can otherwise cache this driver's
  // internal fetch() calls across requests, serving stale query results even
  // on routes marked force-dynamic.
  if (!_sql) _sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });
  return _sql;
}

// Lazy proxy so the connection is only created on first query (not at build time)
export const sql = new Proxy(function () {} as unknown as NeonQueryFunction<false, false>, {
  apply(_t, _this, args) {
    return (client() as unknown as (...a: unknown[]) => unknown)(...args);
  },
  get(_t, prop) {
    return (client() as unknown as Record<PropertyKey, unknown>)[prop];
  },
}) as NeonQueryFunction<false, false>;

export async function getSetting(key: string): Promise<string> {
  const rows = await sql`SELECT value FROM settings WHERE key = ${key}`;
  return rows.length ? (rows[0].value as string) : "";
}

export async function setSetting(key: string, value: string) {
  await sql`INSERT INTO settings (key, value) VALUES (${key}, ${value})
            ON CONFLICT (key) DO UPDATE SET value = ${value}`;
}

export async function recalcOrderTotal(orderId: number) {
  await sql`
    UPDATE orders SET total_amount = COALESCE(
      (SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = ${orderId}), 0
    ) WHERE id = ${orderId}`;
}
