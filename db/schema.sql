-- Baladi Katamon schema (spec v5, section 2). Single source of truth: no
-- migration framework. db/seed.mjs runs this file split naively on ';', so
-- statements must not contain semicolons inside them (no functions/DO blocks).
-- Everything is IF NOT EXISTS so re-running is safe.
--
-- Money is NUMERIC(10,2). Signed ledger amounts: + is credit to the customer
-- (or cash into the wallet), - is debit (or cash out of the wallet).

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name_he TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- is_weekly marks the two alternating vegetable suppliers (Wadi Fukin and
-- Taufik/Husan). Only weekly suppliers have a closing time. Others sell into
-- the coop's stock on no fixed schedule. alt_name is a second display name
-- (the duty sheet calls Taufik "חוסאן"). default_close_dow is 0=Sunday..6.
CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  alt_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_weekly BOOLEAN NOT NULL DEFAULT FALSE,
  default_close_dow INT CHECK (default_close_dow BETWEEN 0 AND 6),
  default_close_time TIME,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- What the coop actually buys from a supplier, and in what unit (spec 4.11):
-- e.g. "סל טאופיק" (whole units only), "מגש 30 ביצים" (whole units only),
-- "ק״ג גבינה" (fractions OK). supplier_price is per purchase unit.
CREATE TABLE IF NOT EXISTS purchase_items (
  id SERIAL PRIMARY KEY,
  supplier_id INT NOT NULL REFERENCES suppliers(id),
  name TEXT NOT NULL,
  supplier_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  whole_units_only BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- source: 'weekly_supplier' products are only orderable in a week whose
-- round includes their supplier; 'stock' products come from the coop's own
-- stock and are orderable every week.
-- per_purchase_unit: how many of this product make ONE purchase unit of
-- purchase_item_id. Basket = 1, half basket = 2, single egg = 30 (tray of 30),
-- 0.5 kg cheese = 2 (per kg). Stored as a divisor, not a fraction, so eggs
-- don't accumulate rounding error (1/30 isn't exact in NUMERIC).
-- A product with no purchase_item is its own purchase unit at its sale price.
CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name_he TEXT NOT NULL,
  short_name_he TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  category_id INT REFERENCES categories(id) ON DELETE SET NULL,
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'stock' CHECK (source IN ('weekly_supplier', 'stock')),
  purchase_item_id INT REFERENCES purchase_items(id) ON DELETE SET NULL,
  per_purchase_unit NUMERIC(10,3) NOT NULL DEFAULT 1 CHECK (per_purchase_unit > 0),
  image_url TEXT,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0
);

-- A customer is usually a household ("אבי ועדי"). phone/email are the
-- primary contact. Extra phones and emails live in customer_contacts. A
-- customer is found by any of them. phone_digits is phone with non-digits
-- stripped, the lookup key.
-- is_duty_participant: exempt from the duty surcharge. Admin-set, permanent,
-- and independent of whether they actually sign up for shifts.
-- merged_into_id: set when an admin merges a duplicate into another customer.
-- The duplicate is kept (inactive) so old references still resolve.
CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  phone_digits TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  is_duty_participant BOOLEAN NOT NULL DEFAULT FALSE,
  on_mailing_list BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('active', 'inactive', 'pending')),
  notes TEXT NOT NULL DEFAULT '',
  merged_into_id INT REFERENCES customers(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS customers_phone_digits_idx ON customers(phone_digits)
  WHERE phone_digits <> '' AND merged_into_id IS NULL;
CREATE INDEX IF NOT EXISTS customers_email_idx ON customers(lower(email));

-- Extra phones/emails. value_key is digits-only for phones, lowercased for
-- emails. Uniqueness across customers.phone_digits and this table can't be an
-- index, so the app checks it on save.
CREATE TABLE IF NOT EXISTS customer_contacts (
  id SERIAL PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('phone', 'email')),
  value TEXT NOT NULL,
  value_key TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_contacts_key_idx ON customer_contacts(kind, value_key);
CREATE INDEX IF NOT EXISTS customer_contacts_customer_idx ON customer_contacts(customer_id);

-- Duty profile ("רשימת התורנים", duty sheet tab "שמות ותפקיד"). Only some
-- customers have one. Anyone can sign up for a slot, profile or not. The
-- profile only feeds the assignment helper.
-- roles: any of 'transport', 'host', 'backup_transport', 'special_transport',
-- 'one_time_host'. supplier_ids: weekly suppliers they'll transport from
-- (empty = any). roster_status: 'active', 'out' (left the roster),
-- 'occasional' (ask from time to time).
CREATE TABLE IF NOT EXISTS duty_profiles (
  customer_id INT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  roles TEXT[] NOT NULL DEFAULT '{}',
  supplier_ids INT[] NOT NULL DEFAULT '{}',
  availability_notes TEXT NOT NULL DEFAULT '',
  desired_frequency TEXT NOT NULL DEFAULT '',
  roster_status TEXT NOT NULL DEFAULT 'active' CHECK (roster_status IN ('active', 'out', 'occasional')),
  distribution_address TEXT NOT NULL DEFAULT ''
);

-- One-time email codes. purpose:
--   'new_customer'  - first order by a phone not yet in customers
--   'account_login' - "החשבון שלי" (customers and duty members)
--   'admin_login'   - admin sign-in for addresses that aren't Google accounts
-- 15-minute validity, 5 wrong tries, throttled per email (see
-- src/app/api/orders/route.ts). A row is deleted once used.
CREATE TABLE IF NOT EXISTS verification_codes (
  id SERIAL PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('new_customer', 'account_login', 'admin_login')),
  email TEXT NOT NULL,
  phone_digits TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS verification_codes_email_idx ON verification_codes(purpose, email);

-- A duty roster period ("סבב 12" in the duty sheet, usually about 10 weeks).
-- Called a "סידור" in the UI so it isn't confused with a weekly ordering round.
CREATE TABLE IF NOT EXISTS duty_periods (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'ended')),
  published_at TIMESTAMPTZ
);

-- One weekly ordering round per pickup date. Future weeks of a duty period
-- exist ahead of time as 'draft' rows, so duty slots can point at them. The
-- Sunday cron opens the next draft round.
-- status: draft -> open -> closed (ordering) -> collected (pickup day) ->
-- locked (an admin marked "הסבב עודכן" after shortages/payments). The
-- previous round stays editable while the next one is open, until locked.
-- summary_token: secret for the read-only weekly order-summary link shared in
-- the distribution group. It stops working once the round is locked.
CREATE TABLE IF NOT EXISTS rounds (
  id SERIAL PRIMARY KEY,
  pickup_date DATE NOT NULL UNIQUE,
  pickup_hours TEXT NOT NULL DEFAULT '',
  duty_period_id INT REFERENCES duty_periods(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed', 'collected', 'locked')),
  opens_at TIMESTAMPTZ,
  week_note TEXT NOT NULL DEFAULT '',
  whatsapp_group_link TEXT NOT NULL DEFAULT '',
  summary_token TEXT NOT NULL DEFAULT '',
  locked_at TIMESTAMPTZ,
  locked_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rounds_status_idx ON rounds(status);

-- Which weekly supplier(s) a round orders from, each with its own closing
-- time. Normally exactly one, alternating week to week. A list rather than a
-- column because the duty sheet shows rare two-supplier weeks (Ramadan).
CREATE TABLE IF NOT EXISTS round_suppliers (
  round_id INT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  supplier_id INT NOT NULL REFERENCES suppliers(id),
  closes_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (round_id, supplier_id)
);

-- At most one order per customer per round. A second checkout edits the
-- existing order (spec 3.3).
-- surcharge: duty surcharge, computed server-side from items_total and the
-- customer's is_duty_participant at order time. Recomputed on every edit and
-- shortage update unless surcharge_waived.
-- total_amount = items_total + surcharge (before shortages).
-- duty_participant: customers.is_duty_participant when the order was
-- placed. Recomputations use this, not the customer's current flag, since a
-- change to the flag only affects future orders (spec 4.5).
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_number INT NOT NULL UNIQUE,
  round_id INT NOT NULL REFERENCES rounds(id),
  customer_id INT NOT NULL REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  items_total NUMERIC(10,2) NOT NULL DEFAULT 0,
  surcharge NUMERIC(10,2) NOT NULL DEFAULT 0,
  duty_participant BOOLEAN NOT NULL DEFAULT FALSE,
  surcharge_waived BOOLEAN NOT NULL DEFAULT FALSE,
  surcharge_waive_reason TEXT NOT NULL DEFAULT '',
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  last_edited_by TEXT NOT NULL DEFAULT 'customer' CHECK (last_edited_by IN ('customer', 'admin')),
  last_edited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmation_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS orders_round_customer_idx ON orders(round_id, customer_id);

-- Names, supplier, prices and purchase mapping are snapshotted at order time
-- so later catalog changes don't rewrite history.
-- supplied_quantity: NULL = supplied as ordered. Otherwise the quantity
-- actually supplied (0 = shortage, removed). It drives the shortage credit.
-- supplier_price: purchase_items.supplier_price at order time (per purchase
-- unit), NULL when the product has no purchase item.
-- surplus_item_id: set when this line is a sale of a surplus item. Such lines
-- have source = 'surplus' and stay out of the supplier purchase plan, since
-- the goods were already bought.
CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INT REFERENCES products(id) ON DELETE SET NULL,
  product_name_he TEXT NOT NULL,
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  supplier_name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'stock',
  purchase_item_id INT REFERENCES purchase_items(id) ON DELETE SET NULL,
  per_purchase_unit NUMERIC(10,3) NOT NULL DEFAULT 1,
  supplier_price NUMERIC(10,2),
  unit_price NUMERIC(10,2) NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  supplied_quantity INT CHECK (supplied_quantity >= 0),
  surplus_item_id INT
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);

-- The customer's account (כרטסת). Balance = SUM(amount). Never stored.
-- + = credit to the customer, - = debt.
-- type:
--   'order_charge'     - -(order total). One per order, kept in sync with the
--                        order while the round isn't locked, and removed if
--                        the order is deleted.
--   'shortage_credit'  - +(credit for unsupplied items incl. any surcharge
--                        drop). One per order, kept in sync with shortages.
--   'payment'          - + cash. With order_id = payment-intake entry for that
--                        order (one per order, re-saving updates it). Without
--                        it = payment recorded from the customer card.
--   'discount'         - + with a reason. With order_id = intake discount
--                        (one per order).
--   'wallet_deposit'   - + money this customer (a duty member) put into the
--                        wallet.
--   'wallet_repayment' - - that money paid back to them from the wallet.
--   'manual'           - +/- correction from the customer card, note required.
--                        The only way to change a locked round.
--   'opening_balance'  - +/- once, at cutover from the Google Sheet.
-- into_wallet: for payments, whether the cash went into the coop wallet (the
-- default, at distribution) or elsewhere (e.g. handed to an admin).
-- Rows of a locked round are never updated or deleted. Mistakes are fixed
-- with a reversing 'manual' row.
CREATE TABLE IF NOT EXISTS customer_transactions (
  id SERIAL PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers(id),
  round_id INT REFERENCES rounds(id),
  order_id INT REFERENCES orders(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('order_charge', 'shortage_credit', 'payment', 'discount',
                                     'wallet_deposit', 'wallet_repayment', 'manual', 'opening_balance')),
  amount NUMERIC(10,2) NOT NULL,
  into_wallet BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customer_transactions_customer_idx ON customer_transactions(customer_id);
CREATE INDEX IF NOT EXISTS customer_transactions_round_idx ON customer_transactions(round_id);
CREATE UNIQUE INDEX IF NOT EXISTS customer_transactions_per_order_idx ON customer_transactions(order_id, type)
  WHERE order_id IS NOT NULL AND type IN ('order_charge', 'shortage_credit', 'payment', 'discount');

-- Surplus from rounding purchases up to whole units (spec 4.11). It carries
-- over across rounds until sold or donated. A sale is an order line pointing
-- here (order_items.surplus_item_id). Remaining = quantity - sold - donated,
-- where "sold" is summed from those lines.
CREATE TABLE IF NOT EXISTS surplus_items (
  id SERIAL PRIMARY KEY,
  round_id INT NOT NULL REFERENCES rounds(id),
  product_id INT NOT NULL REFERENCES products(id),
  quantity INT NOT NULL CHECK (quantity >= 0),
  quantity_donated INT NOT NULL DEFAULT 0 CHECK (quantity_donated >= 0),
  show_in_shop BOOLEAN NOT NULL DEFAULT TRUE,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Weekly duty slots: 'transport' (collects from the week's supplier and pays
-- them from the wallet) and 'host' (distribution at their home: intake,
-- wallet count, group message). partner_customer_id = optional second person
-- (co-host, or an escort for the Wadi Fukin run).
-- assigned_by: 'self' (signed up via My Account) or 'admin'. Self-release is
-- allowed until settings.duty_release_days before the round's pickup date.
CREATE TABLE IF NOT EXISTS duty_slots (
  id SERIAL PRIMARY KEY,
  round_id INT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('transport', 'host')),
  customer_id INT REFERENCES customers(id),
  partner_customer_id INT REFERENCES customers(id),
  is_tentative BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_by TEXT NOT NULL DEFAULT 'admin' CHECK (assigned_by IN ('self', 'admin')),
  confirmed_at TIMESTAMPTZ,
  reminded_publish_at TIMESTAMPTZ,
  reminded_early_at TIMESTAMPTZ,
  reminded_confirm_at TIMESTAMPTZ,
  reminded_details_at TIMESTAMPTZ,
  note TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS duty_slots_round_kind_idx ON duty_slots(round_id, kind);

-- Audit trail of sign-ups, releases and admin moves, used to notify admins
-- about releases.
CREATE TABLE IF NOT EXISTS duty_slot_events (
  id SERIAL PRIMARY KEY,
  slot_id INT NOT NULL REFERENCES duty_slots(id) ON DELETE CASCADE,
  event TEXT NOT NULL CHECK (event IN ('signed_up', 'released', 'assigned', 'unassigned', 'confirmed')),
  customer_id INT REFERENCES customers(id),
  actor TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The coop's single cash wallet, passed between duty members (spec 4.12).
-- Cash in from customers isn't duplicated here: wallet balance =
-- SUM(wallet_entries.amount) + SUM(customer_transactions.amount WHERE type =
-- 'payment' AND into_wallet).
-- entry_type:
--   'supplier_payment' - - paid to the week's supplier
--   'stock_purchase'   - - paid to another supplier (restocking)
--   'deposit'          - + a duty member added money (linked customer row:
--                        'wallet_deposit')
--   'repayment'        - - that money returned to them (linked
--                        'wallet_repayment')
--   'expense'          - - other expense, note required
--   'count_adjustment' - +/- difference recorded at an end-of-distribution count
--   'opening'          - + the wallet's cash at cutover
CREATE TABLE IF NOT EXISTS wallet_entries (
  id SERIAL PRIMARY KEY,
  round_id INT REFERENCES rounds(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('supplier_payment', 'stock_purchase', 'deposit', 'repayment',
                                                 'expense', 'count_adjustment', 'opening')),
  amount NUMERIC(10,2) NOT NULL,
  supplier_id INT REFERENCES suppliers(id),
  customer_id INT REFERENCES customers(id),
  customer_transaction_id INT REFERENCES customer_transactions(id),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS wallet_entries_round_idx ON wallet_entries(round_id);

-- Who physically holds the wallet. The latest row is the current holder.
-- Default flow: host at end of distribution, then next week's transporter.
CREATE TABLE IF NOT EXISTS wallet_handovers (
  id SERIAL PRIMARY KEY,
  holder_customer_id INT NOT NULL REFERENCES customers(id),
  round_id INT REFERENCES rounds(id),
  recorded_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Admin identities (Rotem, Ilan). Duty members are NOT users: their access
-- comes from holding a duty slot in the current week (spec 4.9).
-- login_method: 'google', or 'email_code' for addresses that aren't Google
-- accounts. email is normalized (lowercase, trimmed) on save.
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  customer_id INT REFERENCES customers(id) ON DELETE SET NULL,
  login_method TEXT NOT NULL DEFAULT 'google' CHECK (login_method IN ('google', 'email_code')),
  is_admin BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users(email) WHERE email <> '';

-- Global key/value settings (surcharge rule, message templates, contacts...).
-- Defaults are inserted by db/seed.mjs.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE SEQUENCE IF NOT EXISTS order_number_seq START 1001;
