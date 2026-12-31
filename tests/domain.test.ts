// Run with `npm test` (Node's built-in test runner, with type stripping).
// Covers the business rules in src/lib/domain.ts with the spec's own examples.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sameWeekDay,
  fillTemplate,
  balanceLine,
  canSelfRelease,
  closeDateFor,
  computeSurcharge,
  daysBetween,
  maskEmail,
  nextWeeklySupplier,
  normalizePhone,
  orderTotals,
  purchasePlan,
  weeklyDates,
} from "../src/lib/domain.ts";

test("normalizePhone folds formatting and +972", () => {
  assert.equal(normalizePhone("050-000-0000"), "0500000000");
  assert.equal(normalizePhone("+972 50-000-0000"), "0500000000");
  assert.equal(normalizePhone(""), "");
});

test("surcharge: 0 / 5 / 10 by the 60 ₪ threshold", () => {
  assert.equal(computeSurcharge(59.99, { isParticipant: false }), 5);
  assert.equal(computeSurcharge(60, { isParticipant: false }), 10);
  assert.equal(computeSurcharge(125, { isParticipant: true }), 0);
  assert.equal(computeSurcharge(125, { isParticipant: false, waived: true }), 0);
  assert.equal(computeSurcharge(0, { isParticipant: false }), 0);
});

test("spec 6.1 example: half basket + 18 eggs, participant", () => {
  const t = orderTotals(
    [
      { unitPrice: 33, quantity: 1 },
      { unitPrice: 1, quantity: 18 },
    ],
    { isParticipant: true },
  );
  assert.equal(t.itemsTotal, 51);
  assert.equal(t.surcharge, 0);
  assert.equal(t.total, 51);
  assert.equal(t.shortageCredit, 0);
});

test("shortage that drops the order below 60 ₪ also drops the surcharge 10 → 5", () => {
  // Basket (65) + 12 eggs = 77, +10 surcharge = 87. The basket isn't supplied:
  // 12 eggs + 5 surcharge = 17, so the credit is 87 - 17 = 70 (incl. the 5 ₪ drop).
  const lines = [
    { unitPrice: 65, quantity: 1, suppliedQuantity: 0 },
    { unitPrice: 1, quantity: 12 },
  ];
  const t = orderTotals(lines, { isParticipant: false });
  assert.equal(t.total, 87);
  assert.equal(t.suppliedTotal, 17);
  assert.equal(t.shortageCredit, 70);
});

test("nothing supplied refunds everything, surcharge included", () => {
  const t = orderTotals([{ unitPrice: 33, quantity: 1, suppliedQuantity: 0 }], { isParticipant: false });
  assert.equal(t.total, 38);
  assert.equal(t.shortageCredit, 38);
});

test("supplied above ordered counts as ordered", () => {
  const t = orderTotals([{ unitPrice: 10, quantity: 2, suppliedQuantity: 5 }], { isParticipant: true });
  assert.equal(t.shortageCredit, 0);
});

test("balanceLine: debt → לתשלום, credit → זכות מעודכנת", () => {
  assert.deepEqual(balanceLine(-51), { label: "לתשלום", amount: 51 });
  assert.deepEqual(balanceLine(0), { label: "לתשלום", amount: 0 });
  assert.deepEqual(balanceLine(1089.62), { label: "זכות מעודכנת", amount: 1089.62 });
});

test("purchase plan: 5 baskets + 3 halves → 7 baskets, one half basket surplus", () => {
  const items = new Map([[1, { supplierPrice: 65, wholeUnitsOnly: true }]]);
  const [row] = purchasePlan(
    [
      { productId: 10, quantity: 5, purchaseItemId: 1, perPurchaseUnit: 1, unitPrice: 65 },
      { productId: 11, quantity: 3, purchaseItemId: 1, perPurchaseUnit: 2, unitPrice: 33 },
    ],
    items,
  );
  assert.equal(row.consumption, 6.5);
  assert.equal(row.purchased, 7);
  assert.equal(row.cost, 455);
  assert.deepEqual(row.surplus, { productId: 11, quantity: 1 });
});

test("purchase plan: 2 Wadi halves cost one basket (100), not 110", () => {
  const items = new Map([[2, { supplierPrice: 100, wholeUnitsOnly: true }]]);
  const [row] = purchasePlan([{ productId: 20, quantity: 2, purchaseItemId: 2, perPurchaseUnit: 2, unitPrice: 55 }], items);
  assert.equal(row.purchased, 1);
  assert.equal(row.cost, 100);
  assert.equal(row.surplus, null);
});

test("purchase plan: 75 eggs → 3 trays of 30, 15 eggs surplus; 30 eggs → exactly 1", () => {
  const items = new Map([[3, { supplierPrice: 27, wholeUnitsOnly: true }]]);
  const [row] = purchasePlan([{ productId: 30, quantity: 75, purchaseItemId: 3, perPurchaseUnit: 30, unitPrice: 1 }], items);
  assert.equal(row.purchased, 3);
  assert.deepEqual(row.surplus, { productId: 30, quantity: 15 });
  const [exact] = purchasePlan([{ productId: 30, quantity: 30, purchaseItemId: 3, perPurchaseUnit: 30, unitPrice: 1 }], items);
  assert.equal(exact.purchased, 1);
  assert.equal(exact.surplus, null);
});

test("purchase plan: fractional items (cheese by kg) are not rounded", () => {
  const items = new Map([[4, { supplierPrice: 36, wholeUnitsOnly: false }]]);
  const [row] = purchasePlan([{ productId: 40, quantity: 3, purchaseItemId: 4, perPurchaseUnit: 2, unitPrice: 21 }], items);
  assert.equal(row.purchased, 1.5);
  assert.equal(row.cost, 54);
  assert.equal(row.surplus, null);
});

test("purchase plan: product with no purchase item is bought at its sale price", () => {
  const [row] = purchasePlan([{ productId: 50, quantity: 2, purchaseItemId: null, perPurchaseUnit: 1, unitPrice: 18 }], new Map());
  assert.equal(row.key, "product:50");
  assert.equal(row.cost, 36);
});

test("nextWeeklySupplier alternates and handles empty history", () => {
  const WADI = 1, HUSAN = 2;
  assert.equal(nextWeeklySupplier([], [WADI, HUSAN]), WADI);
  assert.equal(nextWeeklySupplier([[WADI]], [WADI, HUSAN]), HUSAN);
  assert.equal(nextWeeklySupplier([[WADI], [HUSAN]], [WADI, HUSAN]), WADI);
  // After a two-supplier week, go back to whoever was used less recently before it.
  assert.equal(nextWeeklySupplier([[HUSAN], [WADI, HUSAN]], [WADI, HUSAN]), WADI);
  assert.equal(nextWeeklySupplier([[WADI]], []), null);
});

test("closeDateFor: Tuesday close for Thursday and Wednesday pickups", () => {
  assert.equal(closeDateFor("2027-01-07", 2), "2027-01-05"); // Thu -> Tue
  assert.equal(closeDateFor("2027-01-06", 2), "2027-01-05"); // Wed -> Tue
  assert.equal(closeDateFor("2027-01-05", 2), "2027-01-05"); // same day
});

test("weeklyDates and daysBetween", () => {
  assert.deepEqual(weeklyDates("2026-12-31", 3), ["2026-12-31", "2027-01-07", "2027-01-14"]);
  assert.equal(daysBetween("2026-12-29", "2027-01-28"), 30);
});

test("canSelfRelease: allowed until 30 days before", () => {
  assert.equal(canSelfRelease("2027-01-28", "2026-12-29", 30), true);
  assert.equal(canSelfRelease("2027-01-28", "2026-12-30", 30), false);
});

test("maskEmail keeps the start and the domain", () => {
  assert.equal(maskEmail("dana.levi@example.com"), "da***@example.com");
  assert.equal(maskEmail("ab@example.com"), "a***@example.com");
  assert.equal(maskEmail("a@example.com"), "a***@example.com");
  assert.equal(maskEmail("not-an-email"), "***");
});

test("fillTemplate fills placeholders and drops lines whose value is empty", () => {
  const t = "הי {שם}.\nהארנק אצל {ארנק_אצל}.\nלשלם {לשלם}\n{לא_ידוע} נשאר";
  assert.equal(fillTemplate(t, { שם: "דנה", ארנק_אצל: "", לשלם: 120 }), "הי דנה.\nלשלם 120\n{לא_ידוע} נשאר");
  assert.equal(fillTemplate("{a}\n\nb", { a: null }), "b");
});

test("sameWeekDay moves within the Sunday–Saturday week", () => {
  assert.equal(sameWeekDay("2027-01-07", 3), "2027-01-06"); // Thursday -> Wednesday
  assert.equal(sameWeekDay("2027-01-06", 4), "2027-01-07");
  assert.equal(sameWeekDay("2027-01-03", 4), "2027-01-07"); // Sunday -> that Thursday
});
