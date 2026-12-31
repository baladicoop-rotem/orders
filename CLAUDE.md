# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**Baladi Katamon** (בלדי בקטמון) is a Hebrew-language ordering system for a Jerusalem food coop. Members order a vegetable box and other products every week. The system also covers:

- customer accounts with running credit and debt;
- the duty roster (weekly transport and host shifts);
- what the coop pays suppliers, in whole purchase units;
- the single cash wallet that passes between duty members.

Stack: Next.js 14 (App Router), Tailwind, Neon Postgres (serverless driver, tagged-template SQL, no ORM), and Gmail SMTP via Nodemailer, deployed on Vercel. All user-facing text is Hebrew (RTL). Code and comments are English.

It was forked from the Walaja ordering system (`walaja-orders-new` @ `6b72cca`) but is a **separate system** with its own repo (`baladicoop-rotem/orders`), Neon project and Vercel project. Don't port changes to or from Walaja by default.

- Spec (Hebrew, the source of truth for behavior): `docs/אפיון מערכת - בלדי בקטמון (גרסה 5).docx`.
- Phased plan: `docs/PLAN.md`. Section numbers like "4.11" in comments refer to the spec.

## Status

**Phases 0 (fork), 1 (data model), 2 (storefront and "החשבון שלי"), 3 (admin core), 4 (purchasing and surplus), 5 (wallet), 6 (duty roster), 7 (distribution day and reports) and the code for 8 (cutover import, message templates) are done.** `db/schema.sql` and `src/lib/domain.ts` describe the Baladi model. The live Neon DB has this schema, plus seeded categories, suppliers and settings. It also has the coop's admin `users` rows, added by hand with SQL. Further admins are added in the "מנהלים" screen.

What's left is running the import against production at cutover, with the final sheet exports and the wallet count (see "Cutover import" below), then one or two rounds alongside the Google Form.

When a phase lands, rewrite the matching part of this file in the same commit, so it never describes code that no longer exists.

Walaja-only features with no Baladi equivalent were deleted. Phase 3 replaced the whole Walaja admin panel. The deleted features:

- bookkeeping: `cash_transfers` and the kupa;
- pickup points, volunteer assignments, and volunteer roles on `users`;
- round types;
- the distribution, labels, supplier and items reports;
- packaging and supplier deductions;
- the old crons and the WhatsApp reminder list.

## Commands

```bash
npm install
npm run dev       # http://localhost:3000, admin at /woadmin
npm run build     # on the corporate network: NODE_OPTIONS=--use-system-ca npm run build
npm run lint
npm test          # node --test on tests/**/*.test.ts and *.test.mjs (Node 24 type stripping, no framework)
node --use-system-ca --env-file=.env.local db/seed.mjs   # apply schema + seed (idempotent)
```

- **Corporate network:** `next/font` can't fetch Google Fonts on the Mobileye network ("self-signed cert in chain"). `--use-system-ca` makes Node trust the Windows certificate store. Never disable TLS verification instead.
- **Env vars:** see `.env.example`. `neon init` writes the Neon ones (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_BRANCH*`) to the git-ignored `.env.local`. Never print or commit them.
- **The rest:**
  - `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (redirect URI `https://<domain>/api/auth/callback/google`);
  - `NEXTAUTH_URL`, `SESSION_SECRET`;
  - `GMAIL_USER`/`GMAIL_APP_PASSWORD` (the coop Gmail, App Password with 2-step verification), or instead `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`/`MAIL_FROM` for any SMTP relay such as Brevo (used instead of Gmail when `SMTP_HOST` is set, see `src/lib/mailer.ts`; production uses Brevo — `SMTP_USER` is the `...@smtp-brevo.com` login, `SMTP_PASS` an `xsmtpsib-` SMTP key, and Brevo's Security → Authorised IPs blocking must stay off since Vercel's outbound IPs change);
  - `BLOB_READ_WRITE_TOKEN` (optional);
  - `CRON_SECRET`;
  - `NEXT_PUBLIC_SITE_URL`. There's no custom domain yet, so it falls back to the Vercel address `https://orders-eosin-seven.vercel.app`.
- **Crons:** one, `GET /api/cron/daily` every evening (see Admin panel and Duty roster below). It's authenticated with `CRON_SECRET` as a bearer token, and sits outside the middleware matcher.

## Data model (`db/schema.sql`)

The schema file is the single source of truth, and its comments explain each table. There's no migration framework. `db/seed.mjs` strips `--` comments, splits on `;`, and runs every statement, so statements must not contain inner semicolons. Everything is `IF NOT EXISTS`.

- **Changing the schema:** nothing is live yet, so before cutover you can change a table definition freely. Drop the affected tables on Neon, or use a fresh branch (`neon checkout <name> --create`), and re-run the seed.
- **After go-live:** additive changes are `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` in `schema.sql` plus a seed run. Land the DB change in the same push as the code that needs it.

Rules the code must keep:

- **Rounds.** One `rounds` row per weekly pickup date.
  - Future weeks of a duty period exist ahead of time as `draft`, so `duty_slots` can point at them.
  - `round_suppliers` lists the round's weekly supplier(s), each with its own `closes_at`. Normally there's one, alternating Wadi Fukin ↔ Taufik/Husan (`nextWeeklySupplier()`).
  - Products with `source = 'weekly_supplier'` are orderable only in rounds that include their supplier. `stock` products are orderable every week.
  - Status flows `draft → open → closed → collected → locked`. The previous round stays editable (shortages, payments) while the next one is open, until an admin marks it updated (`locked`).
- **Customers.** Found by any phone or email: the primary contact on `customers`, extras in `customer_contacts`. Phones are compared as `normalizePhone()` digits.
  - `is_duty_participant` (no surcharge) is admin-set only, permanent, and independent of actual shift sign-ups.
  - Merging a duplicate sets `merged_into_id` and keeps the row.
- **One order per customer per round** (`orders_round_customer_idx`). A second checkout edits the existing order.
- **Ledger.** The balance is always `SUM(customer_transactions.amount)`. Never store it. `+` = credit, `−` = debt.
  - `order_charge`, `shortage_credit`, and order-linked `payment`/`discount` are one row per order (unique index), kept in sync with the order while its round isn't `locked`.
  - Rows of a locked round are never updated or deleted. Corrections are reversing `manual` rows.
- **Server-side recomputation.** The surcharge and totals are always recomputed server-side with `orderTotals()`/`computeSurcharge()` (thresholds from `settings`), on every edit and shortage update. Never trust client totals or prices.
- **Snapshots.** `order_items` snapshots name, supplier, price, `source`, `purchase_item_id` and `per_purchase_unit` at order time.
- **Purchasing (spec 4.11).** `per_purchase_unit` is a divisor (half basket = 2, egg = 30), not a fraction, so egg counts don't drift.
  - `purchasePlan()` rounds whole-unit items up, prices them at `purchase_items.supplier_price`, and reports the leftover as surplus in the smallest linked sale unit.
  - A product without a purchase item is bought at its sale price.
- **Wallet.** Customer cash isn't duplicated into `wallet_entries`. Wallet balance = `SUM(wallet_entries.amount)` + `SUM(customer_transactions.amount)` where `type = 'payment' AND into_wallet`.
  - A duty member's `deposit`/`repayment` is mirrored by a linked `wallet_deposit`/`wallet_repayment` row on their customer account (it counts as credit).
  - The current wallet holder is the latest `wallet_handovers` row.
- **Admins vs duty members.** `users` holds admins only. Duty members aren't users: their access comes from holding a `duty_slots` row in the current week (`src/lib/duty.ts`). Self-release of a slot is allowed only until `settings.duty_release_days` (30) before it (`canSelfRelease()`).

## Business rules (`src/lib/domain.ts`)

Pure functions with no imports, so `npm test` runs them directly under Node. Keep them free of non-erasable TypeScript (no enums, namespaces or parameter properties).

- New rules from the spec go here, with a test in `tests/domain.test.ts` that uses the spec's own examples.
- Route handlers call these functions rather than re-implementing the math.

## Storefront and "החשבון שלי" (phase 2)

- **Reads:** `src/lib/shop.ts`. `getOpenRound()` is the earliest `rounds` row with status `open`, with its suppliers and whether each has passed its `closes_at` (`isOrderable` = at least one hasn't). `getCatalog()` = available `stock` products + `weekly_supplier` products of the round's still-open suppliers + surplus with something left. Customers are found by any phone (`findCustomerIdByPhone`, follows `merged_into_id`) or email.
- **Writes:** `src/lib/orders.ts`. `resolveLines()` re-prices and validates the cart from the DB, `computeTotals()` applies the surcharge rule from `settings`, and `saveOrder()` writes the order row, its lines, totals and the `order_charge` ledger row in one `sql.transaction()`. Lines of an existing order whose supplier already closed are **frozen**: kept as they are whatever the client sends, shown as locked in the cart, and they block a customer cancel.
- **Surplus sales** are ordinary order lines with `surplus_item_id` and `source = 'surplus'`, priced at the product's current price. Remaining stock is computed, never stored.
- **Who is ordering** (`POST /api/orders`): the "החשבון שלי" session, else the phone. An anonymous submit for a known phone uses the details on file and never changes them, and can't touch an existing order (409 `login_required`). An unknown phone is a new customer: a code to their email (`src/lib/verification.ts`), then the customer is created as `pending` and signed in. Only a signed-in customer ever gets their balance back from an API; everyone gets it in the confirmation email.
- **Cart:** `src/lib/cart.ts` (localStorage). Keys are `p:<productId>` / `s:<surplusItemId>`, the same keys the server uses. Edit mode (`startEditing()`) loads the open order into the cart, and checkout then sends `editing: true`.
- **Sessions:** `src/lib/account.ts`, an HMAC-signed `baladi_account` cookie (customer id + expiry, `settings.account_session_days`), signed with `SESSION_SECRET`. Separate from the admin NextAuth session. Codes for sign-in always go to the email on file.
- **Confirmation email:** `sendOrderConfirmation()` in `src/lib/emails.ts`, on every submit and edit (spec 6.1). No pickup address in it. User text is escaped with `escapeHtml()`.
- **Local testing:** without `GMAIL_USER` or `SMTP_HOST`, `sendMail()` prints to the console outside production, so codes show up in the dev server log. Test against a Neon dev branch, not production: put its `DATABASE_URL` in `.env.development.local` (git-ignored, wins over `.env.local` in `next dev`).

## Admin panel (phase 3)

The nav is in `src/app/woadmin/(panel)/layout.tsx`: לוח בקרה, סבבים, הזמנות, לקוחות, חשבונות, רכש לספקים, עודפים, מוצרים, plus a settings dropdown (general settings, suppliers and purchase items, categories, admins). Client components share `src/components/admin/ui.ts`, which has the class names and `api()`, a fetch wrapper that throws the server's Hebrew error.

- **Writes from admin forms** go through `src/lib/fields.ts`:
  - `pick(body, spec)` keeps only whitelisted columns and coerces them;
  - `insertRow`/`updateRow` build the SQL;
  - each API folder has a `spec.ts` listing its columns.

  Master data is deactivated, not deleted. That covers suppliers, purchase items, admins and products with history.
- **Rounds** (`src/lib/rounds.ts`). Status moves lazily: the storefront and the admin pages call `refreshRoundStatuses()`, which:
  - opens a `draft` round once `opens_at` has passed (NULL means it never opens by itself);
  - closes an `open` round once every round supplier's `closes_at` has passed;
  - marks a round `collected` after its pickup date.

  Only an admin sets `locked`, with `PATCH /api/admin/rounds/[id]` `{action: "lock"}`. Nothing moves a round backwards, so a manual change wins.

  `suggestNextRound()` gives a new round its defaults: a week after the last pickup, the next weekly supplier in rotation, and closing and opening times from settings. Times are Israel-local `"YYYY-MM-DDTHH:MM"` strings, converted in SQL.
- **Orders.** Every admin change goes through `adminSetLines()`, then `syncOrderTotals()`.
  - `adminSetLines()` works line by line, so a line keeps its snapshot price and its supplied quantity.
  - `syncOrderTotals()` recomputes the totals and upserts the order's `order_charge` and `shortage_credit` rows.
  - The surcharge uses `orders.duty_participant` (the flag at order time), not the customer's current flag.
  - A surcharge waiver needs a reason.
  - Deleting an order removes its charge and credit rows. Its payments stay, with `order_id` set to NULL.
  - Nothing on an order changes once its round is locked.
- **Customers** (`src/lib/customers.ts`).
  - A phone is unique across `customers.phone_digits` and `customer_contacts`. `phoneOwner()` checks this on every save.
  - `mergeCustomers()` moves everything from a duplicate to the customer being kept, adds the duplicate's phone and email as contacts, and marks the duplicate inactive with `merged_into_id`. It refuses when both have an order in the same round.
  - The customer card records three kinds of ledger entry: payment; discount (reason required); manual +/− (note required). A manual entry is the only way to fix a locked round.
- **Accounts** (`src/lib/accounts.ts`), each round until it's locked:
  - **Cash intake** (`getIntakeRows`/`saveIntake`): one `payment` row (into the wallet) and one `discount` row per order, upserted, so saving again never doubles. "Previous balance" is everything not tied to that order.
  - **Shortages** (`saveShortages`): `supplied_quantity` per line (NULL means fully supplied), then `syncOrderTotals()`.
  - **Balances report**, with a CSV export and debt reminders. The bulk reminder emails everyone owing at least `debt_reminder_min`; each debtor also gets a `wa.me` link.
- **Dashboard** warnings:
  - past rounds not locked yet;
  - no next round;
  - no transporter or host for the next round;
  - customers waiting for approval.
- **Daily cron** (`/api/cron/daily`, `0 17 * * *` UTC, 19:00 or 20:00 Israel time; Hobby allows one run a day). Every day it sends the duty reminders that are due (see Duty roster). On Saturday (Israel date) it also:
  - creates next week's round with `suggestNextRound()` if there's none. The round then opens by itself at `opens_at`, Sunday morning by default;
  - sends the coming week's confirmation requests;
  - emails `admin_email`: past rounds to update and lock, and free or unconfirmed slots in the next two weeks.
- **Duty members** (`src/lib/duty.ts`). `getDutyAccess(roundId, kind)` allows:
  - an admin;
  - a customer signed in to "החשבון שלי" who holds (or partners) that kind of slot in a round that isn't locked and is within 7 days of today.

  Their screens live outside `/woadmin`, and "החשבון שלי" links to them:
  - `/duty/[roundId]/intake` for the host, saving through `PUT /api/duty/rounds/[id]/intake`, with the same `IntakeScreen` component as the admin page. Their ledger rows record `"duty:<name>"`;
  - `/duty/[roundId]/supplier` for the transporter (see Purchasing below).
- **Dates:** the Neon driver returns a `DATE` as a JS `Date` at local midnight. Always turn it into `"YYYY-MM-DD"` with `dateKey()`, never `toISOString()`: on a machine east of UTC (a dev machine in Israel), `toISOString()` shifts the date back a day.

## Purchasing and surplus (phase 4)

All in `src/lib/purchasing.ts`. Quantities are what was supplied (`supplied_quantity`, else the ordered quantity), so entering shortages also lowers what the supplier is owed. Prices are the order-time snapshots on `order_items`.

- **Supplier plan** (`getSupplierPlans()`): the round's `weekly_supplier` lines run through `purchasePlan()` in `domain.ts`, one block per supplier of the purchase item. For example, 5 baskets + 3 half baskets = 6.5, rounded up to 7 at the supplier price. A product with no purchase item is bought at its own sale price, so it never leaves a surplus. `stock` and `surplus` lines aren't bought from the weekly supplier.
- **Stock list** (`getStockLines()`): stock products ordered, by supplier. It's both the "להשלמת מלאי" report and what the transporter brings to the host. There are no stock quantities yet (spec 4.7, stage two).
- **Money summary** (`getRoundMoney()`): revenue after shortage credits, surcharges, weekly-supplier sales against cost, and the gap that stays with the coop.
- **Surplus**:
  - `registerPlanSurplus()` (the "רישום העודפים" button) puts the rounding-up leftovers on `surplus_items`, one row per round and product, updated rather than duplicated, never below what was already sold or donated.
  - `/woadmin/surplus` edits the list: quantity, shown in shop, note, donate, delete (only if nothing was sold), and add by hand. It also has the "יש עודף למכירה" text for the group.
  - Remaining is always computed: quantity − sold − donated.
- **Screens**: `/woadmin/purchasing?round=` (admin: per-product breakdown, supplier prices, surplus) and `/duty/[roundId]/supplier` (transporter, `getDutyAccess(id, "transport")`: whole units, amount to pay, stock to bring). Both render `SupplierSheet`, with a `wa.me` message to each supplier.
- **Host address** (`getRoundHost()`): the host slot's customer address. It's shown only on these signed-in screens, never on the storefront or in emails (spec 4.8, 4.10).
- The transporter's "שילמתי" button (wallet, phase 5) sits under the sheet on `/duty/[roundId]/supplier`.

## Distribution day and reports (phase 7)

- **The order sheet** (`getRoundSheet()`, `src/lib/distribution.ts`): every order with its lines (supplied quantities when short), the order after shortages, the balance before it, and `balanceLine()` ("לתשלום" or "זכות מעודכנת"), built on `getIntakeRows()`. It feeds all four views in `components/distribution/Sheets.tsx`: labels (3 per A4 row), the pickup list (to pay, "שולם" and "נאסף" tick columns, total to collect), the order summary, and its CSV (`/api/admin/reports/summary-export`).
- **Admin**: `/woadmin/reports?round=` (nav "דוחות") has the round's money summary (`getRoundMoney()`), links to the sheets (`/woadmin/reports/[labels|pickup|summary]`) and other reports, the secret summary link, the morning message, and the orderers to add to the group.
- **Host**: `/duty/[roundId]/distribution` (`getDutyAccess(id, "host")`) has the "baskets are ready" message (`hostMessage()`, editable, copy, and open the round's group link), the summary link, the orderers, and the same sheets at `/duty/[roundId]/sheet/[kind]`.
- **Group summary** `/summary/[token]`: public and read-only, behind `rounds.summary_token`. It shows names, lines and amounts, never phones or the address, and is `noindex`. `roundByToken()` refuses a locked round, so the link dies on lock. `roundHeader()` creates a token for any round that lacks one.
- **Host address** (`getRoundHost()`): the duty profile's `distribution_address` if set, else the customer's address. It goes out only in the host's own message.
- **Orderers** (`getOrderers()`): the round's orderers with phones, first-timers (no order in an earlier round) first, and a copy-all-numbers button.

## Duty roster (phase 6)

- **Periods** (`src/lib/roster.ts`, "סידור" in the UI): `createPeriod()` lays out N weekly pickups. An existing round on a date joins the period; a missing one is created as a draft with `draftForDate()` (`rounds.ts`), whose supplier alternates from the rounds before that date. Each week gets two `duty_slots`, transport and host. A date can belong to only one period. Status `draft → published → ended` (ended lazily once `ends_on` passes).
- **Board** `/woadmin/duty/[id]` (`DutyBoard.tsx`): a column per week like the duty sheet. A slot's editor has the assignment helper (`candidates()`: roster members from `duty_profiles` ranked by role fit, whether they transport from that week's supplier, count in this period, then who waited longest), a customer search for anyone else, a second person, "לא סופי", a note, and per-slot messages (WhatsApp text, or email now). Also CSV export, print, and the group text (`boardGroupText()`). Assigning a different person resets the slot's confirmation and reminder stamps.
- **Pickup day** is Thursday by default. The week's transporter or host (or an admin) can move it to Wednesday of the same week, and back, with the button on `/duty/[roundId]/distribution` and `/duty/[roundId]/supplier` (`PickupDayToggle.tsx`, `POST /api/duty/rounds/[id]/pickup-day`, `movePickupDay()` in `rounds.ts`). Refused once collected or locked, into the past, or to before a supplier's closing time. A duty member's move emails `admin_email`. Admins can still set any date in the round form.
- **Duty profile** is edited on the customer card (`DutyProfileForm.tsx`, `PUT /api/admin/customers/[id]/duty-profile`). It only feeds the helper: anyone can be assigned or sign up without one.
- **Publishing** (`PATCH /api/admin/duty/periods/[id]`, `action: "publish"`) emails everyone assigned (once per slot, `reminded_publish_at`) and opens free slots for sign-up.
- **"התורנויות שלי"** `/account/duty` (`POST /api/account/duty`): active customers sign up for free slots of published periods (atomic: only if still free, `assigned_by = 'self'`); a holder releases their own slot only while `canSelfRelease()` (`duty_release_days`, default 30), which emails `admin_email`; holders and partners confirm. The public board shows names only, never phones or emails. Every change writes `duty_slot_events`.
- **Messages** (`src/lib/dutyMessages.ts`; `confirm` and `details` wording comes from the templates, see phase 8): `publish`, `early` (cron, 14–21 days ahead), `confirm` (cron, Saturday, for the coming week; links to `/duty/confirm` with an HMAC token so no sign-in is needed, and the page confirms with a POST so mail scanners can't), `details` (cron, the day before pickup: what to collect and pay, wallet gap, host address; or baskets to hand out, intake and wallet links, next week's transporter). Each is stamped in `duty_slots.reminded_*_at` and never sent twice by the cron. WhatsApp can't be sent automatically, so admins get the same text as a `wa.me` link.

## Cutover import and message templates (phase 8)

- **Import** `db/import-sheet.mjs` (parsing rules in `db/cutover.mjs`, tested in `tests/cutover.test.mjs`; `db/xlsx.mjs` reads .xlsx with zlib, no dependency). Download both Google Sheets as .xlsx, then:
  `node --use-system-ca --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --env-file=.env.local db/import-sheet.mjs --sheet orders.xlsx --duty duty.xlsx --wallet <amount>`
  It's a dry run unless `--apply`. Output is counts and cell references only, never personal data. It's slow (one HTTP query at a time, a few minutes) and safe to re-run: everything is matched first.
  - **products** (`prices` tab): matched by exact name; existing ones get only the price. New ones take their category from row 3 (created if missing) and their source from row 5 (טאופיק / ואדי = weekly supplier, מלאי קואופ = stock, לא במלאי = stock, not available); where those are empty, both are guessed from the name. Stock products keep their maker (אום הרון, הביקעה) as supplier. Purchase units: basket 1, half basket 2, eggs 30 per tray. Row 4 ("שקיל", sold by weight) isn't imported.
  - **customers** (`customers` tab): rows sharing any phone or email are one person. Matched to the DB by phone or email; new ones are `active`; existing ones only gain missing contacts and the "V" participant flag (pending → active).
  - **opening balances**: one `opening_balance` ledger row per customer with a non-zero balance (the sheet also uses + = credit), skipped for anyone who already has one.
  - **duty profiles** ("שמות ותפקיד"): matched by phone, email, then a unique exact name. Roles, roster status (from the notes: "יוצא/ת" → out, "לברר" → occasional), notes, frequency, distribution address.
  - **periods** (schedule tab): blocks "סבב N" with weeks from `--today` on. Dates are "d/m" text or Sheets date serials with day and month swapped; years are chained back from the newest week (`assignYears()`). Each week's pickup is `default_pickup_dow` in that week. "בעבודה" blocks become drafts; the rest are published with `reminded_publish_at` stamped so nobody gets a publish email. Names match roster names, then customer names, then a unique first name; unmatched text and the week's "הערות" go in the slot note.
  - **wallet**: `--wallet` adds the one `opening` entry, unless there is one.
- **Message templates** (`src/lib/messageTemplates.ts`, edited under "נוסחי הודעות" in /woadmin/settings): the confirm and details messages per role, the host's group message and the morning message. Defaults come from the duty sheet's "ניסוחי הודעות" tab. `getTemplate()` (`db.ts`) returns the stored text or the default; saving the unchanged default stores "". `fillTemplate()` (`domain.ts`) fills `{placeholders}` and drops a line whose placeholder is empty, which is how optional lines work.

## Wallet (phase 5)

- **Balance** (`walletBalance()`, `src/lib/wallet.ts`) = `SUM(wallet_entries.amount)` + intake cash (`customer_transactions` `payment` rows with `into_wallet`). Intake cash is never copied into `wallet_entries`, so editing an intake moves the wallet with no second write. The history shows it as one "מזומן מלקוחות" row per round.
- **Entries** are entered as positive amounts; the sign comes from the type. `deposit` (a duty member's own money) and `repayment` also write a linked `wallet_deposit`/`wallet_repayment` ledger row in one CTE statement, so unrepaid money is credit on their account. Deleting an entry (admin only) deletes the linked row. A repayment can't exceed what that person has outstanding or what's in the wallet. Nothing touches a locked round; admins record such entries with no round.
- **Count** (`recordCount()`): the counted cash minus the expected balance becomes one `count_adjustment` entry, recorded even when it's 0 so the count is visible. A non-zero gap needs a note.
- **Holder**: the latest `wallet_handovers` row. Duty members press "קיבלתי את הארנק"; admins record any handover.
- **Next transporter** (`nextTransportOutlook()`): the next unlocked round's expected supplier payment (this round's plan, or the previous round's while orders are still open, whichever is higher), minus what's already paid, against the balance → "צריך להוסיף X ₪". Shown on the wallet screens and as a dashboard warning.
- **Screens**: `/woadmin/wallet?round=<id|all>` (all actions, history, CSV at `/api/admin/wallet/export`) and `/duty/[roundId]/wallet` (`POST /api/duty/rounds/[id]/wallet`): the transporter pays the supplier, the host counts, both may record stock purchases, their own deposits (always credited to themselves) and repayments. Expenses and the opening balance are admin only.

## Architecture still in use from Walaja

- **Routing.** `src/app/(shop)/` is the public storefront. Its route group exists so `(shop)/layout.tsx` can give it its own look:
  - Tailwind tokens `paper`/`basil` (deep teal)/`tomato`/`ink`/`sun` in `tailwind.config.ts`;
  - Rubik with the `hebrew` subset, and a teal brand bar with the tomato mark (`BrandMark.tsx`, also `src/app/icon.svg`).

  This look is deliberately unlike Walaja's (parchment, olive, serif, round stamp) so the two apps can't be confused. The admin panel uses stock Tailwind `teal-*`/`stone-*` and the system font, with a `teal-900` header. Don't mix the storefront tokens into the admin.
- **Admin panel.** It lives at `/woadmin/*` and `/api/admin/*`, mounted at `/woadmin` (not `/admin`) on purpose; keep that naming.
- **Admin auth.** Gated by `src/middleware.ts`, which reads the NextAuth v4 JWT with `getToken()`. It requires `token.isAdmin` on every `/woadmin/*` page except `/woadmin/login`, and on every `/api/admin/*` route. APIs get a 401; pages redirect to the login page.
  - There are no partial roles: every `users` row is an admin.
  - Two sign-in methods, both in `src/lib/authOptions.ts`, with JWT sessions signed with `SESSION_SECRET`:
    - Google, optional: the provider and its button exist only when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set (the coop runs without it, since Google Cloud asks for a credit card at sign-up);
    - an emailed code (CredentialsProvider `email-code`). `POST /api/admin-login` sends the code and always answers ok, so it can't be used to probe which emails are admins.
  - Both match the email against an active `is_admin` row (`findAdminByEmail()`) through `normalizeEmailForLogin()`, which ignores case, Gmail dots and `+` aliases.
  - A rejected Google sign-in redirects to `/woadmin/login?error=…&email=…`, so the page shows the exact email Google returned.
  - Server code gets the admin with `getAdmin()`. Ledger rows record `adminActor()`, `"admin:<name>"`, in `created_by`.
- **Data access.** `src/lib/db.ts` exports a lazy Neon `sql` client built with `fetchOptions: { cache: "no-store" }`. Without it, Next's Data Cache can serve stale reads. Don't remove it.
  - `getSetting`/`setSetting` read and write the `settings` table.
  - Routes touching per-request DB state declare `export const dynamic = "force-dynamic"`.
- **Email.** `src/lib/mailer.ts` (one Nodemailer transport) and `src/lib/emails.ts` (templates).
  - Templates must stay self-contained: inline styles, `dir="rtl"`.
  - Sending is best-effort. An order never fails because its email failed.
- **WhatsApp.** Only free `wa.me` click-to-chat links: `toIntlPhone()`/`waLink()` in `src/lib/whatsapp.ts`. A human always presses send.
  - Group messages (host pickup message, morning message, roster, surplus) are copy-to-clipboard text, because `wa.me` can't target a group.
- **Images.** Product images go to Vercel Blob via `POST /api/admin/upload` and render with plain `<img>`.

## Conventions

- Money is `NUMERIC(10,2)`, displayed with `formatPrice()` (appends ₪, decimals only when needed).
- Dates are always shown as dd.mm.yy (e.g. 08.04.27), via `formatPickupDate()` / `formatDay()` / `formatCloseTime()` in `src/lib/format.ts`. Don't append the year separately or show raw `YYYY-MM-DD`.
- Hebrew-collation sorting is done in JS (`localeCompare(..., "he")`), not SQL `ORDER BY`, since Postgres's default collation isn't Hebrew-aware.
- Path alias `@/*` → `src/*`. `tests/` is excluded from `tsconfig.json` because it imports with `.ts` extensions for Node.
- Personal data: the coop's sheets contain members' phones, addresses and availability notes. Never copy them into docs, specs, tests or commit messages. Real data enters only through the phase 8 import, into the DB.
