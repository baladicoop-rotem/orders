# Baladi Katamon — implementation plan

The spec is `docs/אפיון מערכת - בלדי בקטמון (גרסה 5).docx` (Hebrew). Section numbers below (e.g. "4.11") refer to it.

This repo started as a copy of the Walaja ordering system (`walaja-orders-new` @ `6b72cca`). It is a **separate system**: its own repo, Neon DB and Vercel project, not a tenant of Walaja. Don't port Baladi features back to Walaja, and don't pull Walaja changes in by default.

Each phase ends with a working build. Walaja code that a phase replaces is deleted in that phase, not left behind.

## Phase 0: fork (done)

- Copied the code without git history, renamed the package, and changed the Hebrew branding (site title, admin header, email subjects and sender name).
- Renamed the localStorage keys from `walaja_*` to `baladi_*`.
- Removed the Walaja-specific pieces:
  - the Tel Aviv storefront route;
  - the one-off `migrate*` routes;
  - the WhatsApp group invite links;
  - the cron entries in `vercel.json`, so nothing runs on Walaja's Friday schedule.
- The customer-facing URL now comes from `NEXT_PUBLIC_SITE_URL`, falling back to `https://orders-eosin-seven.vercel.app`. There's no domain yet.

## Phase 1: data model (done)

Done 2026-12-29. `db/schema.sql` was applied to Neon and seeded with categories, suppliers and settings. The business rules are in `src/lib/domain.ts` with tests in `tests/domain.test.ts`. The Walaja-only features were deleted. What follows is the design as built.

Rewrite `db/schema.sql` and `db/seed.mjs` for the spec's section 2.

- **Weekly rounds:** `rounds` replaces `round_types`, `pickup_points`, `pickup_point_assignments` and `product_round_exclusions`.
  - Each round has a *list* of suppliers (`round_suppliers`), each with its own closing time. The default is one supplier, alternating between Wadi Fukin and Husan/Taufik. A list rather than a single column because the duty sheet shows rare two-supplier weeks.
  - Each round also has: the pickup date, a weekly note, the WhatsApp group link, the wallet holder, and a status (`draft → open → closed → collected → updated/locked`).
- **Suppliers:** `is_weekly`, `default_close_dow`/`default_close_time`, and `alt_name` (Taufik is called "חוסאן" in the duty sheet).
- **Products:** `source` (`weekly_supplier` / `stock`), plus `purchase_item_id` and `purchase_factor`. No max quantity.
- **`purchase_items`:** supplier, name, `supplier_price`, `whole_units_only` (4.11).
- **Customers** gain:
  - extra phones and emails;
  - `is_duty_participant` (admin-set, permanent);
  - `status` (`active` / `inactive` / `pending`);
  - a mailing-list flag;
  - a duty profile: roles, suppliers they'll transport from, availability notes, desired frequency, roster status, and distribution address.
- **`customer_transactions` ledger** (types are in the spec's table in section 2).
  - The balance is always `SUM(amount)`. Never store it.
  - Rows are never deleted; corrections are reversing entries.
- **Orders:** `surcharge` (computed server-side: 0 / 5 / 10 by the 60 ₪ threshold, with the thresholds in `settings`), `last_edited_by`, and the charge transaction id.
  - `order_items` gains `supplier_price`, `purchase_factor` and `supplied_quantity`.
- **New tables:** `surplus_items`, `duty_periods`, `duty_slots` (with an optional second person, a tentative flag, and a confirmation timestamp), and `wallet_entries`.
- **Removed:**
  - `cash_transfers` and `kupa_cash_counts` (replaced by `wallet_entries`);
  - `supplier_deductions` and the packaging-deduction setting and columns (replaced by `purchase_items`);
  - home delivery.
- **Seed:** categories, the weekly suppliers and the settings only. Real products and customers come in through the phase 8 import.

## Phase 2: storefront and "My account" (done)

Done 2026-12-29. See CLAUDE.md "Storefront and החשבון שלי" for how it's built. "My shifts" moves to phase 6 with the roster. A customer can cancel their own order until any of it closes. Admin order editing (phase 3) must keep using `saveOrder()` so the charge stays in sync.

- **Catalog:** shows the week's supplier products plus available stock and surplus items (surplus has a limited quantity).
- **Checkout:**
  - identify the customer by phone (any of their phones, ignoring formatting); a new customer verifies by OTP and starts as `pending`;
  - no pickup choice;
  - the summary shows products, the surcharge, and "לתשלום" or "זכות מעודכנת";
  - the server writes the charge transaction.
- **Confirmation email:** the existing wording (spec 6.1).
- **"החשבון שלי":** login by email OTP, which also serves as the login for duty members.
  - Shows the balance, the ledger and the order history.
  - Lets the customer edit the open round's order until it closes.
  - Includes "my shifts" plus open-slot sign-up (phase 6).

## Phase 3: admin core (done)

Done 2026-12-30. See CLAUDE.md "Admin panel (phase 3)" for how it's built. What changed from the plan:

- **Opening and closing** happen lazily (`refreshRoundStatuses()` on every visit) instead of by cron, because Vercel's Hobby plan runs crons at most once a day. The one cron, Saturday evening, creates next week's round and sends the admin reminder.
- **Duty access** covers only the host's cash intake so far. The transporter's supplier screen comes with phase 4 and the roster with phase 6, both on the same `getDutyAccess()`.
- **Categories and image upload** were kept from Walaja.


- **Orders:** full editing that keeps the ledger charge and surcharge in sync; delete reverses the charge; manual orders.
- **Customers:** list, card with ledger, approve new customers, merge duplicates, deactivate.
- **Accounts:**
  - a mobile payment-intake screen;
  - shortages per item, with automatic credit including the surcharge drop;
  - "round updated" lock;
  - balances report and debt reminders.
- **Crons:** auto-open on Sunday morning; auto-close at each round supplier's closing time; Saturday-evening admin reminder (update stock, shortages and payments).
- **Permissions:** admins (Google or email OTP). Duty members get round-scoped access only in their own week (4.9).

## Phase 4: suppliers, purchasing, surplus (done)

Done 2026-12-30. See CLAUDE.md "Purchasing and surplus (phase 4)". The transporter's "שילמתי" button moves to phase 5 with the wallet. The amount owed to the supplier follows shortages, because the plan uses supplied quantities.


- Supplier summary in whole purchase units, plus the amount to pay (4.11).
- Surplus list (carries over across rounds; sold or donated).
- Transporter screen (4.10), including the host's address.
- Stock restock report (4.7).

## Phase 5: wallet (4.12)

Done 2026-12-30. See CLAUDE.md "Wallet (phase 5)". Also: the storefront and admin got Baladi's own look, distinct from Walaja.

- Wallet entries, linked to the customer ledger when a duty member adds money or gets repaid.
- End-of-distribution count and wallet holder handover.
- "Need to add X ₪" for the next transporter.

## Phase 6: duty roster (4.5)

Done 2026-12-30. See CLAUDE.md "Duty roster (phase 6)". The message wording follows the spec; replace it with the sheet's "ניסוחי הודעות" tab when it's available. The cron is now daily.

- Roughly 10-week periods laid out like the duty sheet (weeks as columns), with the supplier auto-alternating.
- Open sign-up for any active customer. Self-release only until 30 days before the shift; inside 30 days, through an admin.
- Assignment helper: roles, availability, last assigned, count against desired frequency.
- **Reminders** (wording from the sheet's "ניסוחי הודעות" tab):
  - when the period is published;
  - 2–3 weeks before;
  - Saturday night: a confirmation request with a button;
  - Wednesday: operational details (baskets, egg trays, amount to pay, where the wallet is).

## Phase 7: distribution day

Done 2026-12-30. See CLAUDE.md "Distribution day and reports (phase 7)". Also: the reports hub (spec 5), with a money summary per round.

- Labels and the pickup list.
- The host's WhatsApp message (the address appears only there).
- Secret-link order summary for the weekly group; it expires when the round locks.
- Morning message for the group.
- List of orderers' phone numbers, for adding them to the group.

## Phase 8: cutover (code done)

Code done 2026-12-30: `db/import-sheet.mjs` and the message templates, see CLAUDE.md "Cutover import and message templates". Tested on the dev branch with a snapshot of the sheets. Left: run it against production with the final exports and the wallet count on cutover day, then the parallel rounds.

- **Imports:**
  - products and prices (`prices` tab);
  - customers with phones, emails and the participant flag;
  - opening balances (as ledger rows);
  - duty profiles (the duty sheet's "שמות ותפקיד" tab, matched to customers);
  - the current and draft duty periods;
  - the message templates;
  - the opening wallet balance.
- One or two rounds in parallel with the Google Form before switching off the form.

## Answered by the coop (2026-12-31)

- **JACC** no longer exists: no JACC customer, flow or message.
- **Two-supplier weeks** were a one-off. One supplier per week is the norm; the model still allows a list.
- **Pickup day** is Thursday by default (`default_pickup_dow`). The week's duty member or an admin can move it to Wednesday of the same week from the duty screens.
- **Taufik is Husan**: the same supplier.

## Still waiting on the coop (doesn't block phases 1–7)

- Supplier prices and purchase units. Until they arrive, the supplier price defaults to the sale price.
- Opening wallet balance, final balances file, cutover date.
- The Gmail App Password, needed before any email can be tested.
