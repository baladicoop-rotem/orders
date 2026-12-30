// Applies db/schema.sql, then inserts starting reference data: categories,
// suppliers and settings. Real products, customers, opening balances and the
// duty roster come in through the cutover import (docs/PLAN.md phase 8), not
// from here.
//
// Idempotent: the schema is all IF NOT EXISTS, and each seed step only runs
// if its table is empty (settings use ON CONFLICT DO NOTHING).
//
// Usage: node --env-file=.env.local db/seed.mjs
import { neon } from "@neondatabase/serverless";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set (try: node --env-file=.env.local db/seed.mjs)");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);
const __dirname = dirname(fileURLToPath(import.meta.url));

// Spec section 2, as confirmed by the coop.
const CATEGORIES = [
  "ירקות (סל / חצי סל)",
  "ירקות ועשבי תיבול לפי ק״ג/זר",
  "ביצים",
  "שמן זית ומוצרי זית",
  "תבשילים ביתיים",
  "גבינות ומוצרי חלב",
  "לחמים ומאפים",
  "מזווה ותפזורת",
  "ממרחים, דבש ודיבס",
];

// [name, alt_name, is_weekly, close day-of-week (0=Sun), close time]
const SUPPLIERS = [
  ["וואדי פוכין", "חאלד", true, 2, "15:00"],
  ["טאופיק", "חוסאן", true, 2, "18:00"],
  ["אום הרון", "", false, null, null],
  ["הביקעה", "", false, null, null],
];

const SETTINGS = {
  // Duty surcharge (spec 4.5): nothing for participants. Otherwise
  // surcharge_low below the threshold and surcharge_high at or above it,
  // judged on the items total before the surcharge.
  surcharge_threshold: "60",
  surcharge_low: "5",
  surcharge_high: "10",
  // Weekly schedule. Opening is automatic on this day/time (Israel time).
  // Closing comes from each round supplier's closes_at.
  open_dow: "0",
  open_time: "08:00",
  default_pickup_dow: "4",
  closed_message: "טופס ההזמנות סגור ויפתח שוב ביום ראשון בבוקר.",
  distribution_group_name: "חלוקת תוצרת בלדי בקטמון",
  // Contacts printed in the confirmation email (spec 6.1). JSON list of
  // {name, phone, email}, filled in by an admin.
  email_contacts: "[]",
  admin_email: "",
  // Balances report: bulk debt reminders only for debts above this (₪).
  debt_reminder_min: "20",
  // Duty roster (spec 4.5): self-release allowed until this many days before.
  duty_release_days: "30",
  // "החשבון שלי" stays signed in on a device for this many days.
  account_session_days: "30",
};

function schemaStatements(text) {
  // Strip line comments first, so a ';' inside a comment can't split a statement.
  const noComments = text
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");
  return noComments.split(";").map((s) => s.trim()).filter(Boolean);
}

async function isEmpty(table) {
  const rows = await sql.query(`SELECT COUNT(*)::int AS n FROM ${table}`);
  return rows[0].n === 0;
}

async function main() {
  const statements = schemaStatements(readFileSync(join(__dirname, "schema.sql"), "utf8"));
  for (const stmt of statements) await sql.query(stmt);
  console.log(`schema applied (${statements.length} statements)`);

  if (await isEmpty("categories")) {
    for (const [i, name] of CATEGORIES.entries()) {
      await sql`INSERT INTO categories (name_he, sort_order) VALUES (${name}, ${i})`;
    }
    console.log(`categories: ${CATEGORIES.length}`);
  }

  if (await isEmpty("suppliers")) {
    for (const [i, [name, alt, weekly, dow, time]] of SUPPLIERS.entries()) {
      await sql`
        INSERT INTO suppliers (name, alt_name, is_weekly, default_close_dow, default_close_time, sort_order)
        VALUES (${name}, ${alt}, ${weekly}, ${dow}, ${time}, ${i})`;
    }
    console.log(`suppliers: ${SUPPLIERS.length}`);
  }

  for (const [key, value] of Object.entries(SETTINGS)) {
    await sql`INSERT INTO settings (key, value) VALUES (${key}, ${value}) ON CONFLICT (key) DO NOTHING`;
  }
  console.log("settings ensured");
  console.log("done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
