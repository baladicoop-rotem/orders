// Cutover import (phase 8): the coop's Google Sheets into the database.
//
//   node --env-file=.env.local db/import-sheet.mjs --sheet orders.xlsx --duty duty.xlsx [--wallet 1234.5] [--apply]
//
// Download each Google Sheet as .xlsx (File > Download > Microsoft Excel).
// Without --apply it's a dry run: it reads the database and prints what it
// would do. It prints counts and sheet cell references only, never names,
// phones or emails, so its output is safe to paste anywhere.
//
// --sheet   the orders sheet: "prices" tab (row 1 names, row 2 prices,
//           optional row 3 category and row 5 source: טאופיק / ואדי /
//           מלאי קואופ / לא במלאי) and
//           "customers" tab (name, 3 emails, 3 phones, duty participant "V",
//           balance, address).
// --duty    the duty sheet: "שמות ותפקיד" (roster) and the schedule tab.
// --wallet  the opening wallet balance (one 'opening' wallet entry).
// --today   YYYY-MM-DD, default today in Israel. Only schedule weeks from
//           this date on are imported.
// --only    comma list of: products, customers, balances, profiles, periods, wallet.
//
// Safe to run again: everything is matched first and only what's missing is
// added. Existing products get only their price updated; existing customers
// only gain contacts and the participant flag (pending becomes active); a
// customer with an opening balance, a profile, or a period with the same
// name is left alone.

import { neon } from "@neondatabase/serverless";
import { randomBytes } from "node:crypto";
import { readWorkbook } from "./xlsx.mjs";
import {
  assignYears,
  categoryNameFor,
  cellRef,
  cleanName,
  parseDutyCell,
  parseScheduleBlocks,
  pickupInWeek,
  productSourceFrom,
  purchaseUnitFor,
  rolesFrom,
  rosterStatusFrom,
  supplierNameFor,
  suppliersInText,
} from "./cutover.mjs";
import { closeDateFor, normalizeEmail, normalizePhone } from "../src/lib/domain.ts";

// ---------------------------------------------------------------- args

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const APPLY = args.includes("--apply");
const israelToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
const TODAY = opt("today") || israelToday();
const ONLY = new Set((opt("only") || "products,customers,balances,profiles,periods,wallet").split(","));
const SHEET = opt("sheet");
const DUTY = opt("duty");
const WALLET = opt("wallet");

if (!process.env.DATABASE_URL) die("DATABASE_URL is not set (use --env-file)");
if (!SHEET && !DUTY && WALLET === undefined) die("nothing to do: give --sheet, --duty and/or --wallet");
if (!/^\d{4}-\d{2}-\d{2}$/.test(TODAY)) die("--today must be YYYY-MM-DD");
if (WALLET !== undefined && !Number.isFinite(Number(WALLET))) die("--wallet must be a number");

function die(msg) {
  console.error(msg);
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const ACTOR = "import";
const report = [];
const say = (s) => report.push(s);
const refs = (list, max = 30) => (list.length > max ? `${list.slice(0, max).join(", ")} …(+${list.length - max})` : list.join(", "));

const sheet = SHEET ? readWorkbook(SHEET) : null;
const duty = DUTY ? readWorkbook(DUTY) : null;
const tab = (wb, name, file) => {
  const t = wb.get(name);
  if (!t) die(`${file}: no tab named "${name}" (tabs: ${[...wb.keys()].join(", ")})`);
  return t;
};

// ---------------------------------------------------------------- shared lookups

const suppliers = await sql`SELECT id, name, alt_name, is_weekly, default_close_dow, default_close_time FROM suppliers WHERE is_active`;

/** customer id by phone digits / email, following merges. Refreshed as we add. */
const byPhone = new Map();
const byEmail = new Map();
const byName = new Map(); // name -> [ids]
async function loadCustomerKeys() {
  byPhone.clear();
  byEmail.clear();
  byName.clear();
  const cs = await sql`SELECT id, name, phone_digits, email, merged_into_id FROM customers`;
  const root = new Map(cs.map((c) => [c.id, c.merged_into_id]));
  const resolve = (id) => {
    let cur = id;
    for (let i = 0; i < 10 && root.get(cur); i++) cur = root.get(cur);
    return cur;
  };
  for (const c of cs) {
    const id = resolve(c.id);
    if (c.phone_digits) byPhone.set(c.phone_digits, id);
    if (c.email) byEmail.set(normalizeEmail(c.email), id);
    if (!c.merged_into_id) {
      const n = cleanName(c.name);
      byName.set(n, [...(byName.get(n) ?? []), id]);
    }
  }
  for (const k of await sql`SELECT customer_id, kind, value_key FROM customer_contacts`) {
    (k.kind === "phone" ? byPhone : byEmail).set(k.value_key, resolve(k.customer_id));
  }
}
await loadCustomerKeys();

const validPhone = (raw) => {
  const d = normalizePhone(String(raw ?? ""));
  return d.length >= 9 && d.length <= 10 ? d : "";
};
const validEmail = (raw) => {
  const e = normalizeEmail(String(raw ?? ""));
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : "";
};

// ---------------------------------------------------------------- products

if (sheet && ONLY.has("products")) {
  const prices = tab(sheet, "prices", SHEET);
  const names = prices[0] ?? [];
  const values = prices[1] ?? [];
  const existing = new Map((await sql`SELECT id, name_he, price FROM products`).map((p) => [cleanName(p.name_he), p]));
  const cats = new Map((await sql`SELECT id, name_he FROM categories`).map((c) => [c.name_he, c.id]));
  let catOrder = Number((await sql`SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories`)[0].m);
  const newCategories = [];
  let guessed = 0, unavailable = 0;
  const supByName = new Map(suppliers.map((s) => [s.name, s]));
  let added = 0, repriced = 0, same = 0;
  const badPrice = [];
  const noCategory = new Set();
  for (let c = 0; c < names.length; c++) {
    const name = cleanName(names[c]);
    if (!name) continue;
    const price = Number(values[c]);
    if (!Number.isFinite(price) || price < 0) {
      badPrice.push(cellRef(c, 2));
      continue;
    }
    const cur = existing.get(name);
    if (cur) {
      if (Number(cur.price) === price) same++;
      else {
        repriced++;
        if (APPLY) await sql`UPDATE products SET price = ${price} WHERE id = ${cur.id}`;
      }
      continue;
    }
    added++;
    const src = productSourceFrom(prices[4]?.[c]);
    const sheetCat = cleanName(prices[2]?.[c]);
    if (!src || !sheetCat) guessed++;
    // A stock product keeps its maker (אום הרון, הביקעה) as its supplier.
    const fromName = supByName.get(supplierNameFor(name) ?? "") ?? null;
    const sup = src?.supplier ? supByName.get(src.supplier) ?? null : src?.stock ? (fromName?.is_weekly ? null : fromName) : fromName;
    const weekly = Boolean(sup?.is_weekly) && !src?.stock;
    const available = src ? src.available : true;
    if (!available) unavailable++;
    const catName = sheetCat || categoryNameFor(name);
    if (!cats.has(catName)) {
      if (sheetCat) {
        newCategories.push(catName);
        cats.set(catName, APPLY ? (await sql`INSERT INTO categories (name_he, sort_order) VALUES (${catName}, ${++catOrder}) RETURNING id`)[0].id : -1);
      } else noCategory.add(catName);
    }
    if (!APPLY) continue;
    let purchaseItemId = null;
    let perUnit = 1;
    const unit = weekly ? purchaseUnitFor(name) : null;
    if (unit) {
      perUnit = unit.perUnit;
      const found = await sql`SELECT id FROM purchase_items WHERE supplier_id = ${sup.id} AND name = ${unit.item}`;
      purchaseItemId = found[0]?.id
        ?? (await sql`
          INSERT INTO purchase_items (supplier_id, name, supplier_price, whole_units_only)
          VALUES (${sup.id}, ${unit.item}, ${price * perUnit}, TRUE) RETURNING id`)[0].id;
    }
    await sql`
      INSERT INTO products (name_he, price, category_id, supplier_id, source, purchase_item_id, per_purchase_unit, is_available, sort_order)
      VALUES (${name}, ${price}, ${cats.get(catName) ?? null}, ${sup?.id ?? null}, ${weekly ? "weekly_supplier" : "stock"},
              ${purchaseItemId}, ${perUnit}, ${available}, ${c})`;
  }
  say(`products: ${added} new, ${repriced} price changed, ${same} unchanged`);
  if (badPrice.length) say(`  skipped, price not a number: prices!${refs(badPrice)}`);
  if (noCategory.size) say(`  categories missing from the DB (products left without one): ${[...noCategory].join(", ")}`);
  if (newCategories.length) say(`  new categories from the sheet: ${newCategories.join(", ")}`);
  if (unavailable) say(`  ${unavailable} new products marked not available ("לא במלאי")`);
  if (guessed) say(`  ${guessed} new products had no category or source in the sheet: guessed from the name`);
  if (added) say("  purchase units set for weekly baskets and eggs. Check new products in /woadmin/products.");
}

// ---------------------------------------------------------------- customers + balances

if (sheet && (ONLY.has("customers") || ONLY.has("balances"))) {
  const rows = tab(sheet, "customers", SHEET);
  const header = rows[0] ?? [];
  const balanceTitle = cleanName(header[8]) || "יתרה";
  // Group the sheet's rows into people: rows sharing any phone or email.
  const groups = [];
  const keyToGroup = new Map();
  const badPhones = [];
  const noContact = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const name = cleanName(row[0]);
    if (!name) continue;
    const phones = [4, 5, 6].map((c) => {
      const raw = String(row[c] ?? "").trim();
      const d = validPhone(raw);
      if (raw && !d) badPhones.push(cellRef(c, r + 1));
      return d ? { value: raw, key: d } : null;
    }).filter(Boolean);
    const emails = [1, 2, 3].map((c) => validEmail(row[c])).filter(Boolean).map((e) => ({ value: e, key: e }));
    if (!phones.length && !emails.length) noContact.push(`A${r + 1}`);
    const keys = [...phones.map((p) => `p:${p.key}`), ...emails.map((e) => `e:${e.key}`)];
    let g = keys.map((k) => keyToGroup.get(k)).find(Boolean);
    if (!g) {
      g = { rows: [], name, phones: [], emails: [], address: "", participant: false, balance: 0, balanceRows: 0 };
      groups.push(g);
    }
    g.rows.push(r + 1);
    for (const p of phones) if (!g.phones.some((x) => x.key === p.key)) g.phones.push(p);
    for (const e of emails) if (!g.emails.some((x) => x.key === e.key)) g.emails.push(e);
    for (const k of keys) keyToGroup.set(k, g);
    if (!g.address) g.address = cleanName(row[9]);
    if (String(row[7] ?? "").trim().toUpperCase() === "V") g.participant = true;
    const bal = Number(String(row[8] ?? "").replace(/[^\d.-]/g, "") || 0);
    if (Number.isFinite(bal) && bal !== 0) {
      g.balance = Math.round((g.balance + bal) * 100) / 100;
      g.balanceRows++;
    }
  }

  let created = 0, matched = 0, contactsAdded = 0, flagged = 0, activated = 0, contactClash = 0;
  const conflicting = [];
  const dupRows = groups.filter((g) => g.rows.length > 1).map((g) => g.rows.join("+"));
  const multiBalance = groups.filter((g) => g.balanceRows > 1).map((g) => g.rows.join("+"));
  for (const g of groups) {
    const ids = new Set([...g.phones.map((p) => byPhone.get(p.key)), ...g.emails.map((e) => byEmail.get(e.key))].filter(Boolean));
    // No contacts at all: the name is the only key. Only a unique exact match counts.
    if (!g.phones.length && !g.emails.length && (byName.get(g.name) ?? []).length === 1) ids.add(byName.get(g.name)[0]);
    if (ids.size > 1) {
      conflicting.push(g.rows.join("+"));
      g.customerId = null;
      continue;
    }
    if (ids.size === 1) {
      g.customerId = [...ids][0];
      matched++;
    }
    if (!ONLY.has("customers")) continue;
    if (!g.customerId) {
      created++;
      if (APPLY) {
        const [p0, ...pRest] = g.phones;
        const [e0, ...eRest] = g.emails;
        const row = await sql`
          INSERT INTO customers (name, phone, phone_digits, email, address, is_duty_participant, status, notes)
          VALUES (${g.name}, ${p0?.value ?? ""}, ${p0?.key ?? ""}, ${e0?.value ?? ""}, ${g.address}, ${g.participant}, 'active',
                  ${"יובא מגיליון ההזמנות"})
          RETURNING id`;
        g.customerId = row[0].id;
        for (const c of [...pRest.map((p) => ({ ...p, kind: "phone" })), ...eRest.map((e) => ({ ...e, kind: "email" }))]) {
          await sql`INSERT INTO customer_contacts (customer_id, kind, value, value_key) VALUES (${g.customerId}, ${c.kind}, ${c.value}, ${c.key})`;
        }
      } else {
        // Dry run: a stand-in id, so the roster and schedule steps can match them.
        g.customerId = -created;
      }
      for (const p of g.phones) byPhone.set(p.key, g.customerId);
      for (const e of g.emails) byEmail.set(e.key, g.customerId);
      byName.set(g.name, [...(byName.get(g.name) ?? []), g.customerId]);
      continue;
    }
    // Existing customer: add what's missing, never change what's there.
    const cur = (await sql`SELECT phone_digits, email, status, is_duty_participant, address FROM customers WHERE id = ${g.customerId}`)[0];
    const have = await sql`SELECT kind, value_key FROM customer_contacts WHERE customer_id = ${g.customerId}`;
    const has = (kind, key) =>
      (kind === "phone" ? cur.phone_digits === key : normalizeEmail(cur.email) === key) ||
      have.some((h) => h.kind === kind && h.value_key === key);
    for (const c of [...g.phones.map((p) => ({ ...p, kind: "phone" })), ...g.emails.map((e) => ({ ...e, kind: "email" }))]) {
      if (has(c.kind, c.key)) continue;
      const owner = (c.kind === "phone" ? byPhone : byEmail).get(c.key);
      if (owner && owner !== g.customerId) {
        contactClash++;
        continue;
      }
      contactsAdded++;
      if (APPLY) await sql`INSERT INTO customer_contacts (customer_id, kind, value, value_key) VALUES (${g.customerId}, ${c.kind}, ${c.value}, ${c.key})`;
    }
    if (g.participant && !cur.is_duty_participant) {
      flagged++;
      if (APPLY) await sql`UPDATE customers SET is_duty_participant = TRUE WHERE id = ${g.customerId}`;
    }
    if (cur.status === "pending") {
      activated++;
      if (APPLY) await sql`UPDATE customers SET status = 'active' WHERE id = ${g.customerId}`;
    }
    if (APPLY && !cur.address && g.address) await sql`UPDATE customers SET address = ${g.address} WHERE id = ${g.customerId}`;
  }
  if (ONLY.has("customers")) {
    say(`customers: ${groups.length} people in the sheet: ${created} new, ${matched} already in the DB`);
    if (matched) say(`  existing: ${contactsAdded} contacts added, ${flagged} marked duty participants, ${activated} pending → active`);
    if (dupRows.length) say(`  rows merged as one person (shared phone or email): customers!rows ${refs(dupRows)}`);
    if (conflicting.length) say(`  SKIPPED, contacts belong to different customers in the DB: customers!rows ${refs(conflicting)}`);
    if (contactClash) say(`  ${contactClash} contacts not added: already belong to another customer`);
    if (badPhones.length) say(`  phones that don't look like Israeli numbers (ignored): customers!${refs(badPhones)}`);
    if (noContact.length) say(`  no phone or email (can only be found by name): customers!${refs(noContact)}`);
    say(`  duty participants (V): ${groups.filter((g) => g.participant).length}`);
  }

  if (ONLY.has("balances")) {
    const withBalance = groups.filter((g) => g.balance !== 0);
    const already = new Set((await sql`SELECT DISTINCT customer_id FROM customer_transactions WHERE type = 'opening_balance'`).map((r) => r.customer_id));
    let added = 0, skipped = 0, credit = 0, debt = 0, pending = 0;
    for (const g of withBalance) {
      if (g.customerId && already.has(g.customerId)) {
        skipped++;
        continue;
      }
      if (!g.customerId) {
        pending++;
        continue;
      }
      added++;
      if (g.balance > 0) credit += g.balance;
      else debt += g.balance;
      if (APPLY) {
        await sql`
          INSERT INTO customer_transactions (customer_id, type, amount, note, created_by)
          VALUES (${g.customerId}, 'opening_balance', ${g.balance}, ${`${balanceTitle} (גיליון ההזמנות)`}, ${ACTOR})`;
      }
    }
    say(`opening balances: ${added} to add (credit ${credit.toFixed(2)}, debt ${debt.toFixed(2)}, net ${(credit + debt).toFixed(2)}), ${skipped} customers already have one`);
    if (pending) say(`  ${pending} balances not added: their customer isn't in the DB`);
    if (multiBalance.length) say(`  balances summed over merged rows: customers!rows ${refs(multiBalance)}`);
  }
  if (APPLY) await loadCustomerKeys();
}

// ---------------------------------------------------------------- duty profiles

/** roster name -> customer id, for matching schedule cells. */
const rosterNames = new Map();

if (duty) {
  const rows = tab(duty, "שמות ותפקיד", DUTY);
  const existing = new Set((await sql`SELECT customer_id FROM duty_profiles`).map((r) => r.customer_id));
  let created = 0, kept = 0;
  const unmatched = [];
  const ambiguous = [];
  const byPhoneOnly = { phone: 0, email: 0, name: 0 };
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const name = cleanName(row[0]);
    if (!name) continue;
    const phone = validPhone(row[2]);
    const email = validEmail(row[5]);
    let id = (phone && byPhone.get(phone)) || null;
    if (id) byPhoneOnly.phone++;
    if (!id && email && byEmail.get(email)) {
      id = byEmail.get(email);
      byPhoneOnly.email++;
    }
    if (!id) {
      const n = byName.get(name) ?? [];
      if (n.length === 1) {
        id = n[0];
        byPhoneOnly.name++;
      } else if (n.length > 1) ambiguous.push(`A${r + 1}`);
    }
    if (!id) {
      unmatched.push(`A${r + 1}`);
      continue;
    }
    rosterNames.set(name, id);
    if (!ONLY.has("profiles")) continue;
    if (existing.has(id)) {
      kept++;
      continue;
    }
    created++;
    existing.add(id);
    const notes = [row[3], row[4]].map(cleanName).filter(Boolean).join(" · ");
    if (APPLY) {
      await sql`
        INSERT INTO duty_profiles (customer_id, roles, supplier_ids, availability_notes, desired_frequency, roster_status, distribution_address)
        VALUES (${id}, ${rolesFrom(row[1])}::text[], '{}'::int[], ${notes}, ${cleanName(row[7])},
                ${rosterStatusFrom(`${row[3] ?? ""} ${row[4] ?? ""}`)}, ${cleanName(row[6])})
        ON CONFLICT (customer_id) DO NOTHING`;
    }
  }
  if (ONLY.has("profiles")) {
    say(`duty profiles: ${created} new, ${kept} customers already have one; matched by phone ${byPhoneOnly.phone}, email ${byPhoneOnly.email}, name ${byPhoneOnly.name}`);
    if (unmatched.length) say(`  NOT MATCHED to a customer (add them, then run again): שמות ותפקיד!${refs(unmatched)}`);
    if (ambiguous.length) say(`  same name as several customers: שמות ותפקיד!${refs(ambiguous)}`);
  }
}

// ---------------------------------------------------------------- duty periods

if (duty && ONLY.has("periods")) {
  const schedName = [...duty.keys()].find((n) => n.startsWith("סידור עבודה") && !n.includes("לפני"));
  if (!schedName) die(`${DUTY}: no schedule tab ("סידור עבודה ...")`);
  const blocks = parseScheduleBlocks(duty.get(schedName));
  const years = assignYears(blocks.map((b) => b.columns.map((c) => c.dm)), TODAY);
  const settings = new Map((await sql`SELECT key, value FROM settings WHERE key IN ('default_pickup_dow', 'open_dow', 'open_time')`).map((s) => [s.key, s.value]));
  const pickupDow = settings.get("default_pickup_dow") ? Number(settings.get("default_pickup_dow")) : 4;
  const openDow = settings.get("open_dow") ? Number(settings.get("open_dow")) : 0;
  const openTime = settings.get("open_time") || "08:00";
  const weekly = suppliers.filter((s) => s.is_weekly);

  const customerNames = new Map();
  for (const [n, ids] of byName) if (ids.length === 1) customerNames.set(n, ids[0]);
  const matchName = (n) => {
    const name = cleanName(n);
    if (rosterNames.has(name)) return rosterNames.get(name);
    if (customerNames.has(name)) return customerNames.get(name);
    // A first name that's the first word of exactly one roster name.
    const hits = [...rosterNames].filter(([full]) => full.split(" ")[0] === name);
    return hits.length === 1 ? hits[0][1] : null;
  };

  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    const weeks = b.columns
      .map((c, i) => ({ ...c, anchor: years[bi][i], pickup: pickupInWeek(years[bi][i], pickupDow) }))
      .filter((w) => w.pickup >= TODAY);
    if (!weeks.length) continue;
    const label = `${b.name} (${weeks[0].pickup} – ${weeks[weeks.length - 1].pickup}, ${weeks.length} weeks${b.isDraft ? ", draft" : ", published"})`;
    const dates = weeks.map((w) => w.pickup);
    const taken = await sql`
      SELECT DISTINCT p.id, p.name FROM rounds r JOIN duty_periods p ON p.id = r.duty_period_id
      WHERE r.pickup_date = ANY(${dates}::date[])`;
    if (taken.some((t) => t.name === b.name)) {
      say(`period ${label}: already imported, skipped`);
      continue;
    }
    if (taken.length) {
      say(`period ${label}: SKIPPED, its weeks already belong to "${taken.map((t) => t.name).join(", ")}"`);
      continue;
    }
    const gaps = weeks.slice(1).map((w, i) => (Date.parse(w.anchor) - Date.parse(weeks[i].anchor)) / 86400000).filter((g) => g !== 7);
    let assigned = 0, tentative = 0, partners = 0, unmatchedCells = [], noSupplier = [], roundsNew = 0, roundsKept = 0;
    let periodId = null;
    if (APPLY) {
      periodId = (await sql`
        INSERT INTO duty_periods (name, starts_on, ends_on, status, published_at)
        VALUES (${b.name}, ${dates[0]}, ${dates[dates.length - 1]}, ${b.isDraft ? "draft" : "published"}, ${b.isDraft ? null : new Date().toISOString()})
        RETURNING id`)[0].id;
    }
    for (const w of weeks) {
      const supIds = suppliersInText(w.location, weekly);
      if (!supIds.length) noSupplier.push(w.pickup);
      const existing = await sql`SELECT id FROM rounds WHERE pickup_date = ${w.pickup}::date`;
      let roundId = existing[0]?.id ?? null;
      if (roundId) roundsKept++;
      else roundsNew++;
      if (APPLY && !roundId) {
        const last = await sql`SELECT pickup_hours, whatsapp_group_link FROM rounds WHERE pickup_date < ${w.pickup}::date ORDER BY pickup_date DESC LIMIT 1`;
        const opensAt = `${closeDateFor(w.pickup, openDow)}T${openTime}`;
        roundId = (await sql`
          INSERT INTO rounds (pickup_date, pickup_hours, whatsapp_group_link, opens_at, summary_token)
          VALUES (${w.pickup}, ${last[0]?.pickup_hours ?? ""}, ${last[0]?.whatsapp_group_link ?? ""},
                  (${opensAt}::timestamp AT TIME ZONE 'Asia/Jerusalem'), ${randomBytes(18).toString("hex")})
          RETURNING id`)[0].id;
        for (const sid of supIds) {
          const s = weekly.find((x) => x.id === sid);
          const dow = s.default_close_dow ?? new Date(`${w.pickup}T12:00:00Z`).getUTCDay();
          const closesAt = `${closeDateFor(w.pickup, dow)}T${s.default_close_time ? String(s.default_close_time).slice(0, 5) : "18:00"}`;
          await sql`
            INSERT INTO round_suppliers (round_id, supplier_id, closes_at)
            VALUES (${roundId}, ${sid}, (${closesAt}::timestamp AT TIME ZONE 'Asia/Jerusalem'))`;
        }
      }
      if (APPLY) {
        await sql`UPDATE rounds SET duty_period_id = ${periodId} WHERE id = ${roundId}`;
        await sql`INSERT INTO duty_slots (round_id, kind) VALUES (${roundId}, 'transport'), (${roundId}, 'host') ON CONFLICT (round_id, kind) DO NOTHING`;
      }
      for (const kind of ["transport", "host"]) {
        const raw = w[kind];
        const cell = parseDutyCell(raw);
        const ids = cell.names.map(matchName);
        const who = ids[0] ?? null;
        const partner = ids[1] ?? null;
        const missed = cell.names.filter((_, i) => !ids[i]);
        if (missed.length) unmatchedCells.push(cellRef(w.col, b.rows[kind]));
        if (who) assigned++;
        if (cell.tentative) tentative++;
        if (partner) partners++;
        // Whatever couldn't be matched stays readable in the note.
        const note = [missed.length ? `בגיליון: ${raw}` : "", kind === "transport" ? w.note : ""].filter(Boolean).join(" · ");
        if (APPLY && (who || note || cell.tentative)) {
          const slot = await sql`
            UPDATE duty_slots SET customer_id = ${who}, partner_customer_id = ${partner}, is_tentative = ${cell.tentative},
                   assigned_by = 'admin', note = ${note},
                   reminded_publish_at = ${b.isDraft ? null : new Date().toISOString()}
            WHERE round_id = ${roundId} AND kind = ${kind} AND customer_id IS NULL AND note = ''
            RETURNING id`;
          if (slot.length && who) {
            await sql`INSERT INTO duty_slot_events (slot_id, event, customer_id, actor) VALUES (${slot[0].id}, 'assigned', ${who}, ${ACTOR})`;
          }
        }
      }
    }
    say(`period ${label}: ${roundsNew} new draft rounds, ${roundsKept} existing rounds joined; ${assigned} slots assigned (${tentative} tentative, ${partners} with a partner)`);
    if (unmatchedCells.length) say(`  names not matched (kept in the slot note): ${schedName}!${refs(unmatchedCells)}`);
    if (noSupplier.length) say(`  no weekly supplier recognized in "מיקום" for: ${refs(noSupplier)} (set it on the round)`);
    if (gaps.length) say(`  weeks not 7 days apart (check the dates): ${gaps.join(", ")} days`);
    say(`  pickup set to weekday ${pickupDow} of each week (settings: default_pickup_dow); change a round's date in /woadmin/rounds if needed`);
  }
}

// ---------------------------------------------------------------- wallet

if (WALLET !== undefined && ONLY.has("wallet")) {
  const amount = Math.round(Number(WALLET) * 100) / 100;
  const has = await sql`SELECT amount FROM wallet_entries WHERE entry_type = 'opening'`;
  if (has.length) say(`wallet: already has an opening balance (${has.map((h) => Number(h.amount).toFixed(2)).join(", ")}), skipped`);
  else {
    say(`wallet: opening balance ${amount.toFixed(2)}`);
    if (APPLY) {
      await sql`INSERT INTO wallet_entries (entry_type, amount, note, created_by) VALUES ('opening', ${amount}, ${"יתרת פתיחה במעבר למערכת"}, ${ACTOR})`;
    }
  }
}

console.log(`${APPLY ? "APPLIED" : "DRY RUN (nothing written; add --apply)"} — today ${TODAY}`);
for (const line of report) console.log(line);
