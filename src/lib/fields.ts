// Whitelisted partial updates for the admin CRUD routes: each route declares
// which columns a request body may set and how each value is coerced, and
// only keys present in the body are written. Table and column names come
// from code, never from the request.
import { sql } from "./db";

export type Coerce = (v: unknown) => unknown;

export const str: Coerce = (v) => String(v ?? "").trim();
export const num: Coerce = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const bool: Coerce = (v) => v === true || v === "true" || v === 1 || v === "1";
export const intOrNull: Coerce = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Math.trunc(Number(v)));
export const strOrNull: Coerce = (v) => (v == null || String(v).trim() === "" ? null : String(v).trim());
export const timeOrNull: Coerce = (v) => (/^\d{2}:\d{2}$/.test(String(v ?? "")) ? String(v) : null);

export function pick(body: Record<string, unknown>, spec: Record<string, Coerce>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, coerce] of Object.entries(spec)) {
    if (key in body) out[key] = coerce(body[key]);
  }
  return out;
}

export async function insertRow(table: string, values: Record<string, unknown>): Promise<number> {
  const keys = Object.keys(values);
  const placeholders = keys.map((_, i) => `$${i + 1}`).join(", ");
  const rows = await sql.query(
    `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${placeholders}) RETURNING id`,
    keys.map((k) => values[k]),
  );
  return (rows as Record<string, unknown>[])[0].id as number;
}

export async function updateRow(table: string, id: number, values: Record<string, unknown>) {
  const keys = Object.keys(values);
  if (!keys.length) return;
  const set = keys.map((k, i) => `${k} = $${i + 1}`).join(", ");
  await sql.query(`UPDATE ${table} SET ${set} WHERE id = $${keys.length + 1}`, [...keys.map((k) => values[k]), id]);
}
