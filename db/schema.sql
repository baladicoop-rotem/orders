CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name_he TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  image_url TEXT,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  name_ar TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name_he TEXT NOT NULL,
  name_ar TEXT NOT NULL DEFAULT '',
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  category_id INT REFERENCES categories(id) ON DELETE SET NULL,
  image_url TEXT,
  max_qty INT NOT NULL DEFAULT 3,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  sort_order INT NOT NULL DEFAULT 0,
  -- Flags whether this product carries the store-wide packaging fee
  -- (settings.packaging_deduction_amount — one shared rate, not a
  -- per-product amount, since it's the same for every product that has
  -- one). The effective per-unit amount is snapshotted onto
  -- order_items.packaging_deduction at order time, same historical-accuracy
  -- reasoning as unit_price/supplier below.
  has_packaging_deduction BOOLEAN NOT NULL DEFAULT FALSE,
  -- Shorter display name used on printed labels, where 70-105mm cells have
  -- little room; separate from name_he so the storefront/reports can keep
  -- showing the full product name. Defaults to a copy of name_he so there's
  -- always something to print and it's easy to edit down from there.
  short_name_he TEXT NOT NULL DEFAULT '',
  -- Optional free-text blurb shown on the storefront under the product
  -- name, same purpose as categories.description above.
  description TEXT NOT NULL DEFAULT ''
);

-- A concurrent, independently-schedulable ordering track (the original
-- weekly Walaja round, plus e.g. a monthly Tel Aviv round) — each with its
-- own open/closed state, next date, storefront copy, and pickup points.
-- The regular round is a row here too, not a hardcoded special case.
CREATE TABLE IF NOT EXISTS round_types (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_he TEXT NOT NULL,
  ordering_open BOOLEAN NOT NULL DEFAULT FALSE,
  next_delivery_date DATE,
  closed_message TEXT NOT NULL DEFAULT '',
  intro_text TEXT NOT NULL DEFAULT '',
  allow_home_delivery BOOLEAN NOT NULL DEFAULT TRUE
);

-- A product excluded from a round type's storefront/checkout. Absence of a
-- row means included — so new products and new round types both default to
-- "available everywhere" without needing to backfill/re-tag the catalog.
CREATE TABLE IF NOT EXISTS product_round_exclusions (
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  round_type_id INT NOT NULL REFERENCES round_types(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, round_type_id)
);

CREATE TABLE IF NOT EXISTS pickup_points (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  neighborhood TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  pickup_hours TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  round_type_id INT NOT NULL REFERENCES round_types(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- Login identities. Each user can be an admin (is_admin, full access),
-- a volunteer (is_volunteer, selectable for pickup-point/home-delivery
-- assignment and read-only elsewhere), or both — see CLAUDE.md's
-- Permissions section. email is the Google-login key (required, unique
-- among non-empty values) once someone can actually sign in as this user.
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_volunteer BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users(email) WHERE email <> '';

-- Which volunteer covers which pickup point for a given delivery round.
-- Kept separate from pickup_points since the assignment changes weekly.
CREATE TABLE IF NOT EXISTS pickup_point_assignments (
  id SERIAL PRIMARY KEY,
  delivery_date DATE NOT NULL,
  pickup_point_id INT NOT NULL REFERENCES pickup_points(id) ON DELETE CASCADE,
  volunteer_id INT REFERENCES users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS pickup_point_assignments_idx
  ON pickup_point_assignments(delivery_date, pickup_point_id);

CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  is_whatsapp_member BOOLEAN NOT NULL DEFAULT FALSE,
  default_pickup_point_id INT REFERENCES pickup_points(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  -- Which round the customer's very first order was in. Set once on insert,
  -- never updated. NULL for customers created before this was tracked.
  first_round_type_id INT REFERENCES round_types(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS customers_phone_idx ON customers(phone) WHERE phone <> '';

-- One-time email codes a NEW customer (phone not yet in customers) has to
-- enter before their first order is accepted. See POST /api/orders. A row is
-- deleted once used; expired rows are ignored.
CREATE TABLE IF NOT EXISTS customer_verification_codes (
  id SERIAL PRIMARY KEY,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  code TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customer_verification_codes_email_idx ON customer_verification_codes(email);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_number INT NOT NULL UNIQUE,
  customer_id INT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  pickup_point_id INT REFERENCES pickup_points(id) ON DELETE SET NULL,
  is_home_delivery BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  volunteer_id INT REFERENCES users(id) ON DELETE SET NULL,
  round_type_id INT NOT NULL REFERENCES round_types(id),
  delivery_date DATE,
  confirmation_sent_at TIMESTAMPTZ,
  reminder_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS orders_delivery_date_idx ON orders(delivery_date);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INT REFERENCES products(id) ON DELETE SET NULL,
  product_name_he TEXT NOT NULL,
  product_name_ar TEXT NOT NULL DEFAULT '',
  supplier TEXT NOT NULL DEFAULT '',
  -- Snapshot of the product's supplier_id at order time, alongside the
  -- free-text supplier name above — the name can drift if the supplier is
  -- later renamed (which would break reports that match old order_items.supplier
  -- text against the current suppliers.name), while this id-based reference
  -- keeps resolving to the correct supplier regardless of renames. Null for
  -- rows placed before this column existed, or where the product/its
  -- supplier link no longer exists — reports fall back to the text snapshot
  -- in that case.
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  unit_price NUMERIC(10,2) NOT NULL,
  -- Snapshot of the effective per-unit packaging fee at order time
  -- (products.has_packaging_deduction ? that round's
  -- settings.packaging_deduction_amount : 0) — same historical-accuracy
  -- reasoning as unit_price/supplier above: if the store-wide rate changes
  -- later, past orders must keep whatever was true when they were placed.
  packaging_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
  quantity INT NOT NULL CHECK (quantity > 0)
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- Per-round MANUAL offset against a supplier's payment, on top of any
-- automatic packaging deduction (products.has_packaging_deduction /
-- order_items.packaging_deduction above) — for ad-hoc extras the systematic
-- per-unit fee doesn't cover (a prior overpayment, a return, anything the
-- admin needs to net off — hence the free-text notes). Keyed by supplier
-- NAME, not suppliers.id, because the supplier report itself groups by
-- order_items.supplier (a free-text snapshot, not a linked FK).
CREATE TABLE IF NOT EXISTS supplier_deductions (
  id SERIAL PRIMARY KEY,
  delivery_date DATE NOT NULL,
  supplier_name TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS supplier_deductions_idx
  ON supplier_deductions(delivery_date, supplier_name);

-- Manual cash-reconciliation ledger: every movement of cash between two
-- entities for a round, entered by hand (actual cash reported to the admin),
-- not derived from computed order totals, since those can diverge from what
-- really happened with cash. Both ends of a transfer are typed
-- (from_type/to_type); a concrete id (volunteer or supplier) is only set
-- when that side's type needs one — 'customers'/'kupa'/'packaging'/
-- 'other_expense' are generic, id-less entities. 'other_expense' only ever
-- makes sense as a destination (paying an expense out), never a source;
-- 'packaging' can be either (e.g. money incorrectly allocated to packaging
-- moved back to קופה). Replaces the old two-table split
-- (volunteer_settlements "receipts" + volunteer_payments "payments") with
-- one generic ledger: a receipt is just a transfer INTO a volunteer, a
-- payment is just a transfer OUT of one.
CREATE TABLE IF NOT EXISTS cash_transfers (
  id SERIAL PRIMARY KEY,
  delivery_date DATE NOT NULL,
  from_type TEXT NOT NULL,
  from_volunteer_id INT REFERENCES users(id) ON DELETE CASCADE,
  from_supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  to_type TEXT NOT NULL,
  to_volunteer_id INT REFERENCES users(id) ON DELETE CASCADE,
  to_supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  -- Set on the rows created in bulk by the "מילוי אוטומטי לפי סבב" button
  -- (POST /api/admin/cash-transfers/auto-fill) — lets that endpoint refuse
  -- to run twice for the same round, and lets the UI badge auto-generated
  -- rows. Never set by the regular add/edit form.
  is_auto_filled BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS cash_transfers_from_volunteer_idx ON cash_transfers(from_volunteer_id);
CREATE INDEX IF NOT EXISTS cash_transfers_to_volunteer_idx ON cash_transfers(to_volunteer_id);
CREATE INDEX IF NOT EXISTS cash_transfers_to_supplier_idx ON cash_transfers(to_supplier_id);

-- A physically-counted cash-in-hand snapshot for קופה, one per round —
-- distinct from cash_transfers (which models movements): this is just "how
-- much cash is actually in the box right now," typed in directly rather than
-- derived from summing transfers, so it can be compared against the computed
-- total. Meaningless aggregated across rounds (it's a point-in-time count,
-- not a sum), so it's only ever shown/edited for one selected round, never
-- on the "כל הסבבים" view.
CREATE TABLE IF NOT EXISTS kupa_cash_counts (
  delivery_date DATE PRIMARY KEY,
  amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE SEQUENCE IF NOT EXISTS order_number_seq START 1001;
