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

**Phases 0 (fork), 1 (data model) and 2 (storefront and "החשבון שלי") are done.** `db/schema.sql` and `src/lib/domain.ts` describe the Baladi model. The live Neon DB has this schema, plus seeded categories, suppliers and settings. There's no admin UI for rounds or products yet (phase 3), so the storefront shows the closed message until rounds exist.

**The admin panel is still inherited Walaja code written against the old schema.** That includes:

- the admin orders, products, categories, suppliers, users and settings pages, and their `/api/admin` routes;
- the labels, supplier and items reports;
- most of `src/lib/types.ts` (the storefront uses `src/lib/shop.ts`'s types instead).

Those pages and routes still reference tables that no longer exist (`round_types`, `pickup_points`, `product_round_exclusions`, `delivery_date` on orders...). They compile, but fail at runtime. Phases 2–3 replace them.

- Don't patch them piecemeal. Rewrite each area as its phase in `docs/PLAN.md` says.
- When a phase lands, rewrite the matching part of this file in the same commit, so it never describes code that no longer exists.

Walaja-only features with no Baladi equivalent were deleted outright in phase 1: bookkeeping/`cash_transfers`/kupa, pickup points and volunteer assignments, the distribution and rounds-comparison reports, packaging and supplier deductions, the reminder-email and auto-open crons, and the WhatsApp reminder list.

## Commands

```bash
npm install
npm run dev       # http://localhost:3000, admin at /woadmin
npm run build     # on the corporate network: NODE_OPTIONS=--use-system-ca npm run build
npm run lint
npm test          # node --test on tests/**/*.test.ts (Node 24 type stripping, no framework)
node --use-system-ca --env-file=.env.local db/seed.mjs   # apply schema + seed (idempotent)
```

- **Corporate network:** `next/font` can't fetch Google Fonts on the Mobileye network ("self-signed cert in chain"). `--use-system-ca` makes Node trust the Windows certificate store. Never disable TLS verification instead.
- **Env vars:** see `.env.example`. `neon init` writes the Neon ones (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_BRANCH*`) to the git-ignored `.env.local`. Never print or commit them.
- **The rest:**
  - `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (redirect URI `https://<domain>/api/auth/callback/google`);
  - `NEXTAUTH_URL`, `SESSION_SECRET`;
  - `GMAIL_USER`/`GMAIL_APP_PASSWORD` (the coop Gmail, App Password with 2-step verification);
  - `BLOB_READ_WRITE_TOKEN` (optional);
  - `CRON_SECRET`;
  - `NEXT_PUBLIC_SITE_URL`. There's no domain yet, so it falls back to `https://baladi-orders.vercel.app`.
- **Crons:** `vercel.json` crons are intentionally empty until phase 3 adds Baladi's schedule (auto-open on Sunday morning, close per round supplier, Saturday-night admin reminder).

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
- **Admins vs duty members.** `users` holds admins only. Duty members aren't users: their access comes from holding a `duty_slots` row in the current week (phase 3). Self-release of a slot is allowed only until `settings.duty_release_days` (30) before it (`canSelfRelease()`).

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
- **Local testing:** without `GMAIL_USER`, `sendMail()` prints to the console outside production, so codes show up in the dev server log. Test against a Neon dev branch, not production: put its `DATABASE_URL` in `.env.development.local` (git-ignored, wins over `.env.local` in `next dev`).

## Architecture still in use from Walaja

- **Routing.** `src/app/(shop)/` is the public storefront. Its route group exists so `(shop)/layout.tsx` can give it its own look:
  - Tailwind tokens `parchment`/`olive`/`fig`/`ink`/`wheat`;
  - Frank Ruhl Libre + Heebo with the `hebrew` subset.

  The admin panel deliberately keeps stock `green-700`/`stone-*` and the system font. Don't mix the two.
- **Admin panel.** It lives at `/woadmin/*` and `/api/admin/*`, mounted at `/woadmin` (not `/admin`) on purpose; keep that naming.
- **Admin auth.** Gated by `src/middleware.ts`, which reads the NextAuth v4 JWT with `getToken()`.
  - Google sign-in: `src/lib/authOptions.ts`, JWT sessions signed with `SESSION_SECRET`.
  - Non-admins are blocked from all `/api/admin` mutations and from the settings pages (`ADMIN_ONLY_PREFIXES`).
  - The `signIn` callback redirects to `/woadmin/login?error=…&email=…`, so the login page can show the exact email Google returned. Matching uses `normalizeEmailForLogin()`, which handles Gmail dots and `+` aliases.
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
- Hebrew-collation sorting is done in JS (`localeCompare(..., "he")`), not SQL `ORDER BY`, since Postgres's default collation isn't Hebrew-aware.
- Path alias `@/*` → `src/*`. `tests/` is excluded from `tsconfig.json` because it imports with `.ts` extensions for Node.
- Personal data: the coop's sheets contain members' phones, addresses and availability notes. Never copy them into docs, specs, tests or commit messages. Real data enters only through the phase 8 import, into the DB.
