// The cutover import's parsing rules (db/cutover.mjs). Fake names only.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assignYears,
  categoryNameFor,
  parseDayMonth,
  parseDutyCell,
  parseScheduleBlocks,
  pickupInWeek,
  productSourceFrom,
  purchaseUnitFor,
  rolesFrom,
  rosterStatusFrom,
  suppliersInText,
} from "../db/cutover.mjs";

test("parseDayMonth reads d/m text and day/month-swapped serials", () => {
  assert.deepEqual(parseDayMonth("26/11"), { d: 26, m: 11 });
  assert.deepEqual(parseDayMonth("19/2\nרמאדן"), { d: 19, m: 2 });
  assert.deepEqual(parseDayMonth("31.3"), { d: 31, m: 3 });
  // 46114 is 2026-04-02 in Excel, typed as 4/2: February 4th.
  assert.deepEqual(parseDayMonth("46114.0"), { d: 4, m: 2 });
  assert.equal(parseDayMonth(""), null);
  assert.equal(parseDayMonth("יום חמישי"), null);
});

test("assignYears chains blocks backwards across a year boundary", () => {
  const newest = [{ d: 4, m: 2 }, { d: 11, m: 2 }];
  const older = [{ d: 24, m: 12 }, { d: 31, m: 12 }, { d: 7, m: 1 }];
  assert.deepEqual(assignYears([newest, older], "2026-02-01"), [
    ["2026-02-04", "2026-02-11"],
    ["2025-12-24", "2025-12-31", "2026-01-07"],
  ]);
});

test("pickupInWeek moves a Wednesday anchor to the week's Thursday", () => {
  assert.equal(pickupInWeek("2026-02-04", 4), "2026-02-05");
  assert.equal(pickupInWeek("2026-02-04", 3), "2026-02-04");
});

test("parseScheduleBlocks reads titles, dates and labeled rows", () => {
  const rows = [
    ["סבב 12\nבעבודה", "יום חמישי", "יום חמישי"],
    ["", "4/2", "11/2"],
    ["מיקום", "חוסאן", "ואדי פוכין"],
    ["הובלה", "דנה?", "יוסי + רון"],
    ["ארוח", "מאיה", ""],
    ["הערות", "", "חג"],
    ["סבב 11", "יום חמישי"],
    ["", "28/1"],
    ["הובלה", "רון"],
  ];
  const b = parseScheduleBlocks(rows);
  assert.equal(b.length, 2);
  assert.equal(b[0].name, "סבב 12");
  assert.equal(b[0].isDraft, true);
  assert.equal(b[1].isDraft, false);
  assert.deepEqual(b[0].columns[1], { col: 2, dm: { d: 11, m: 2 }, location: "ואדי פוכין", transport: "יוסי + רון", host: "", note: "חג" });
  assert.equal(b[1].columns[0].location, "");
});

test("parseDutyCell splits partners and flags tentative", () => {
  assert.deepEqual(parseDutyCell("דנה?"), { names: ["דנה"], tentative: true });
  assert.deepEqual(parseDutyCell("יוסי + רון"), { names: ["יוסי", "רון"], tentative: false });
  assert.deepEqual(parseDutyCell("יוסי/רון"), { names: ["יוסי", "רון"], tentative: false });
  assert.deepEqual(parseDutyCell(""), { names: [], tentative: false });
});

test("suppliersInText matches by name or alt name, ignoring a doubled vav", () => {
  const sups = [
    { id: 1, name: "וואדי פוכין", alt_name: "חאלד" },
    { id: 2, name: "טאופיק", alt_name: "חוסאן" },
  ];
  assert.deepEqual(suppliersInText("ואדי פוכין", sups), [1]);
  assert.deepEqual(suppliersInText("ואדי פוכין + חוסאן", sups), [1, 2]);
  assert.deepEqual(suppliersInText("", sups), []);
});

test("rolesFrom and rosterStatusFrom map the roster tab", () => {
  assert.deepEqual(rolesFrom("הובלה/חלוקה"), ["host", "transport"]);
  assert.deepEqual(rolesFrom("חלוקה/הובלות מיוחדות"), ["host", "special_transport"]);
  assert.deepEqual(rolesFrom("גיבוי הובלה"), ["backup_transport"]);
  assert.deepEqual(rolesFrom("אירוח חד פעמי"), ["one_time_host"]);
  assert.equal(rosterStatusFrom("יוצאת מהסבב"), "out");
  assert.equal(rosterStatusFrom("לברר"), "occasional");
  assert.equal(rosterStatusFrom(""), "active");
});

test("product rules: baskets, eggs, and not confusing salad with a basket", () => {
  assert.deepEqual(purchaseUnitFor("חצי סל ירקות טאופיק"), { item: "סל ירקות", perUnit: 2 });
  assert.deepEqual(purchaseUnitFor("ביצים טאופיק"), { item: "תבנית 30 ביצים", perUnit: 30 });
  assert.equal(purchaseUnitFor("סלט חצילים קלויים בתנור מהואדי"), null);
  assert.equal(categoryNameFor("סלט חצילים קלויים בתנור מהואדי"), "תבשילים ביתיים");
  assert.equal(categoryNameFor("חמאת בוטנים"), "ממרחים, דבש ודיבס");
  assert.equal(categoryNameFor("חצי ק\"ג חמאה מהואדי"), "גבינות ומוצרי חלב");
  assert.equal(categoryNameFor("קינואה לבנה"), "מזווה ותפזורת");
});

test("productSourceFrom reads the prices tab's source row", () => {
  assert.deepEqual(productSourceFrom("ואדי"), { supplier: "וואדי פוכין", stock: false, available: true });
  assert.deepEqual(productSourceFrom("טאופיק"), { supplier: "טאופיק", stock: false, available: true });
  assert.deepEqual(productSourceFrom("מלאי קואופ"), { supplier: null, stock: true, available: true });
  assert.deepEqual(productSourceFrom("לא במלאי"), { supplier: null, stock: true, available: false });
  assert.equal(productSourceFrom(""), null);
});
