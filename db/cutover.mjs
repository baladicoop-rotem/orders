// Pure parsing rules for the cutover import (db/import-sheet.mjs): no DB, no
// files, so tests/cutover.test.mjs can run them directly. All the knowledge
// of how the coop's Google Sheets are laid out lives here.

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, "0");
export const ymd = (t) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const utc = (y, m, d) => Date.UTC(y, m - 1, d);

// ---------------------------------------------------------------- duty schedule dates

/**
 * A date cell of the duty schedule as { d, m }, or null. The sheet holds
 * "d/m" text ("26/11", "31.3", "19/2 רמאדן"), but Sheets turned any "d/m"
 * that also reads as US "m/d" into a date serial. So a serial's month is
 * really the day and its day the month, and its year means nothing.
 */
export function parseDayMonth(cell) {
  const s = String(cell ?? "").trim();
  if (!s) return null;
  if (/^\d+(\.0+)?$/.test(s) && Number(s) > 20000) {
    const t = Date.UTC(1899, 11, 30) + Number(s) * DAY;
    const dt = new Date(t);
    return valid(dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  const m = s.match(/(\d{1,2})\s*[/.]\s*(\d{1,2})/);
  return m ? valid(Number(m[1]), Number(m[2])) : null;
}
function valid(d, m) {
  return d >= 1 && d <= 31 && m >= 1 && m <= 12 ? { d, m } : null;
}

/**
 * Years for each block's { d, m } list. Blocks are newest first, as in the
 * sheet, each in date order. The newest block's last week gets the year that
 * puts it closest to `today`. Every other date is the latest one before the
 * date after it (the next week, or the newer block's first week).
 * Returns the same shape with "YYYY-MM-DD" strings (null stays null).
 */
export function assignYears(blocks, today) {
  const t0 = Date.parse(`${today}T00:00:00Z`);
  const out = blocks.map((b) => b.map(() => null));
  let next = null; // the date (ms) just after the current position, going back in time
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    for (let i = b.length - 1; i >= 0; i--) {
      const dm = b[i];
      if (!dm) continue;
      let t;
      if (next === null) {
        const y = new Date(t0).getUTCFullYear();
        t = [y - 1, y, y + 1].map((yy) => utc(yy, dm.m, dm.d)).sort((a, c) => Math.abs(a - t0) - Math.abs(c - t0))[0];
      } else {
        const y = new Date(next).getUTCFullYear();
        t = utc(y, dm.m, dm.d);
        if (t >= next) t = utc(y - 1, dm.m, dm.d);
      }
      out[bi][i] = ymd(t);
      next = t;
    }
  }
  return out;
}

/** The pickup date in the same Sunday–Saturday week as `anchor`, on weekday `dow`. */
export function pickupInWeek(anchor, dow) {
  const t = Date.parse(`${anchor}T00:00:00Z`);
  const sunday = t - new Date(t).getUTCDay() * DAY;
  return ymd(sunday + dow * DAY);
}

/**
 * The schedule tab as blocks: { title, name, isDraft, columns: [{ col, date
 * cell, location, transport, host, note }] }. A block starts at a row whose
 * column A is "סבב N"; the next row has the dates; then labeled rows.
 */
export function parseScheduleBlocks(rows) {
  const blocks = [];
  let cur = null;
  rows.forEach((r, ri) => {
    const a = String(r[0] ?? "").replace(/\s+/g, " ").trim();
    const title = a.match(/^סבב\s*(\d+)/);
    if (title) {
      cur = { title: a, name: `סבב ${title[1]}`, isDraft: /בעבודה/.test(a), row: ri + 1, dateRow: null, labels: {} };
      blocks.push(cur);
      return;
    }
    if (!cur) return;
    if (cur.dateRow === null && !a) {
      cur.dateRow = r;
      return;
    }
    const key = a.startsWith("מיקום") ? "location" : a.startsWith("הובלה") ? "transport" : a.startsWith("ארוח") || a.startsWith("אירוח") ? "host" : a.startsWith("הערות") ? "note" : null;
    if (key && !cur.labels[key]) cur.labels[key] = { row: ri + 1, cells: r };
  });
  return blocks
    .filter((b) => b.dateRow)
    .map((b) => {
      const columns = [];
      for (let c = 1; c < b.dateRow.length; c++) {
        const dm = parseDayMonth(b.dateRow[c]);
        if (!dm) continue;
        const cell = (k) => String(b.labels[k]?.cells?.[c] ?? "").trim();
        columns.push({ col: c, dm, location: cell("location"), transport: cell("transport"), host: cell("host"), note: cell("note") });
      }
      return { name: b.name, title: b.title, isDraft: b.isDraft, row: b.row, rows: { transport: b.labels.transport?.row, host: b.labels.host?.row }, columns };
    });
}

/** "A1"-style reference for a 0-based column and 1-based row. */
export function cellRef(col, row) {
  let s = "";
  let n = col + 1;
  while (n > 0) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    n = Math.floor((n - 1) / 26);
  }
  return `${s}${row}`;
}

/**
 * A slot cell: "דנה", "דנה?" (tentative), "דנה + יוסי" or "דנה/יוסי"
 * (a partner). Returns { names, tentative } with at most two names.
 */
export function parseDutyCell(cell) {
  const s = String(cell ?? "").replace(/\s+/g, " ").trim();
  if (!s) return { names: [], tentative: false };
  const tentative = s.includes("?");
  const names = s
    .replace(/\?/g, "")
    .split(/\s*[+/]\s*/)
    .map((x) => x.trim())
    .filter(Boolean);
  return { names, tentative };
}

/** Weekly suppliers mentioned in a "מיקום" cell, matched by name or alt name. */
export function suppliersInText(text, suppliers) {
  const norm = (x) => String(x ?? "").replace(/וו/g, "ו").replace(/\s+/g, " ").trim();
  const t = norm(text);
  if (!t) return [];
  return suppliers.filter((s) => [s.name, s.alt_name].map(norm).some((n) => n && t.includes(n))).map((s) => s.id);
}

// ---------------------------------------------------------------- roster tab ("שמות ותפקיד")

/** Roles of a "תפקיד" cell, in duty_profiles.roles terms. */
export function rolesFrom(text) {
  let t = String(text ?? "");
  const roles = [];
  if (/אירוח חד.?פעמי/.test(t)) roles.push("one_time_host");
  else if (/חלוקה|אירוח|ארוח/.test(t)) roles.push("host");
  if (/הובלות מיוחדות/.test(t)) roles.push("special_transport");
  t = t.replace(/הובלות מיוחדות/g, "");
  if (/גיבוי/.test(t)) roles.push("backup_transport");
  else if (/הובלה/.test(t)) roles.push("transport");
  return roles;
}

/** roster_status from the free-text availability and "סבב חדש" columns. */
export function rosterStatusFrom(text) {
  const t = String(text ?? "");
  if (/יוצא|יצא|יצאה|לצאת|לא נכנס|לא נכנסת|לא ממשיך|לא ממשיכה/.test(t)) return "out";
  if (/לברר/.test(t)) return "occasional";
  return "active";
}

// ---------------------------------------------------------------- products ("prices" tab)

/** Product name as it should be stored: trimmed, single spaces. */
export const cleanName = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/** Which supplier (by its name in the suppliers table) a product name points to. */
export function supplierNameFor(product) {
  if (/טאופיק/.test(product)) return "טאופיק";
  if (/מהואדי|וואדי|ואדי/.test(product)) return "וואדי פוכין";
  if (/אום הרון/.test(product)) return "אום הרון";
  if (/ביקעה/.test(product)) return "הביקעה";
  return null;
}

/**
 * The prices tab's row 5 ("מקור"): a weekly supplier, coop stock, or stock
 * that's out right now. Returns { supplier (name in the suppliers table, or
 * null), stock, available }, or null when the cell is empty or unknown.
 */
export function productSourceFrom(text) {
  const t = cleanName(text);
  if (/טאופיק/.test(t)) return { supplier: "טאופיק", stock: false, available: true };
  if (/ואדי/.test(t)) return { supplier: "וואדי פוכין", stock: false, available: true };
  if (/לא במלאי/.test(t)) return { supplier: null, stock: true, available: false };
  if (/מלאי/.test(t)) return { supplier: null, stock: true, available: true };
  return null;
}

/**
 * The category (by name) for a new product, when the prices tab's row 3
 * doesn't give one. First matching rule wins;
 * anything else is pantry. Admins fix the odd one in the products screen.
 */
const BASKET = /(^|\s)סל(\s|$)/; // not "סלט"
const CATEGORY_RULES = [
  [BASKET, "ירקות (סל / חצי סל)"],
  [/ביצים/, "ביצים"],
  [/חמאת (בוטנים|שקדים)|דיבס|דבש|טחינה/, "ממרחים, דבש ודיבס"],
  [/שמן זית|זיתים/, "שמן זית ומוצרי זית"],
  [/גבינ|לאבנה|חמאה|חלב|סאמנה|מקדוש/, "גבינות ומוצרי חלב"],
  [/מאפים|חובז|מנקיש|פיצה|רקייקה|בסבוסה/, "לחמים ומאפים"],
  [/ממולא|מקלובה|מג'דרה|עלי גפן|עלי כרוב|סמבוסק|סלט/, "תבשילים ביתיים"],
  [/ענבים|פלפל חריף/, "ירקות ועשבי תיבול לפי ק״ג/זר"],
];
export function categoryNameFor(product) {
  for (const [re, name] of CATEGORY_RULES) if (re.test(product)) return name;
  return "מזווה ותפזורת";
}

/**
 * How a weekly supplier's product is bought: baskets and half baskets are
 * one "סל ירקות" purchase unit per 1 or 2, single eggs are 30 to a tray.
 * Returns { item, perUnit } or null (bought at its own price).
 */
export function purchaseUnitFor(product) {
  if (BASKET.test(product)) return { item: "סל ירקות", perUnit: /חצי/.test(product) ? 2 : 1 };
  if (/ביצים/.test(product)) return { item: "תבנית 30 ביצים", perUnit: 30 };
  return null;
}
