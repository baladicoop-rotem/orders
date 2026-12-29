import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { CashTransfer, ROUND_DATE_COOKIE, Supplier, User, dateKey, resolveRoundDateParam } from "@/lib/types";
import {
  getAllRoundsSummary,
  getSupplierBalances,
  getVolunteerAssignments,
  RoundSummaryRow,
  SupplierBalance,
  UNASSIGNED_VOLUNTEER,
  volunteerGroupTotal,
} from "@/lib/reports";
import { getSessionRole } from "@/lib/auth";
import BookkeepingManager from "@/components/BookkeepingManager";

export const dynamic = "force-dynamic";

export default async function BookkeepingPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  const role = await getSessionRole();
  const dates = (await sql`
    SELECT DISTINCT o.delivery_date, r.slug AS round_slug
    FROM orders o JOIN round_types r ON r.id = o.round_type_id
    WHERE o.delivery_date IS NOT NULL
    ORDER BY o.delivery_date DESC LIMIT 20`) as { delivery_date: string; round_slug: string }[];
  const cookieDate = cookies().get(ROUND_DATE_COOKIE)?.value;
  const resolvedDate = resolveRoundDateParam(searchParams.date, cookieDate, dates, { allowAll: true });
  // A specific round can still be picked here even if it's open/in the
  // future (an admin may already need to record transfers for it) — but the
  // "כל הסבבים" aggregate below only ever includes CLOSED rounds (delivery
  // date already passed): an open round's orders/order_items exist before
  // any cash has actually been collected, so folding it into the aggregate
  // would show premature, still-changing totals. Enforced via `delivery_date
  // < CURRENT_DATE` in the transfers/ordersTotal queries below and inside
  // getSupplierBalances()/getAllRoundsSummary() in reports.ts.
  const selectedDate = resolvedDate === "all" ? null : resolvedDate;

  // Self-healing create: kupa_cash_counts was added after initial deploy, so
  // a plain SELECT would 500 on a DB that hasn't had schema.sql re-applied.
  // Only needed (and only ever shown) for a single selected round, never on
  // the "כל הסבבים" view.
  let actualKupaAmount: number | null = null;
  // The round immediately before the selected one (dates is DESC-sorted), for
  // the "did קופה change by exactly what the transfers say" integrity check
  // — null stays null if that round exists but was never counted (unknown,
  // not zero), distinct from there being no previous round at all (assumed 0).
  let previousActualKupaAmount: number | null = null;
  if (selectedDate) {
    await sql`
      CREATE TABLE IF NOT EXISTS kupa_cash_counts (
        delivery_date DATE PRIMARY KEY,
        amount NUMERIC(10,2) NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
    const rows = await sql`SELECT amount FROM kupa_cash_counts WHERE delivery_date = ${selectedDate}`;
    actualKupaAmount = Number(rows[0]?.amount ?? 0);

    const currentIndex = dates.findIndex((d) => dateKey(d.delivery_date) === selectedDate);
    const previousDateEntry = currentIndex !== -1 ? dates[currentIndex + 1] : undefined;
    if (previousDateEntry) {
      const prevKey = dateKey(previousDateEntry.delivery_date);
      const prevRows = await sql`SELECT amount FROM kupa_cash_counts WHERE delivery_date = ${prevKey}`;
      previousActualKupaAmount = prevRows.length ? Number(prevRows[0].amount) : null;
    } else {
      previousActualKupaAmount = 0;
    }
  }

  // Expected-to-collect per volunteer for this round, per the distribution
  // report (getVolunteerAssignments) — compared on-screen against what
  // cash_transfers actually records as received from customers. Round-
  // specific, like the actual-kupa figures above, so skipped on "כל הסבבים".
  const expectedByVolunteer: { id: number; name: string; amount: number }[] = [];
  if (selectedDate) {
    const { volunteerEntries } = await getVolunteerAssignments(selectedDate);
    for (const [name, group] of volunteerEntries) {
      if (name === UNASSIGNED_VOLUNTEER || !group.volunteerId) continue;
      const amount = volunteerGroupTotal(group);
      if (amount > 0) expectedByVolunteer.push({ id: group.volunteerId, name, amount });
    }
  }

  const [volunteers, suppliers, transfers, supplierBalances, ordersTotal, admins, roundSummaries] = (await Promise.all([
    sql`SELECT * FROM users WHERE is_active = TRUE AND is_volunteer = TRUE ORDER BY sort_order, id`,
    sql`SELECT * FROM suppliers WHERE is_active = TRUE ORDER BY sort_order, id`,
    selectedDate
      ? sql`
          SELECT t.*, fv.name AS from_volunteer_name, fs.name AS from_supplier_name,
                 tv.name AS to_volunteer_name, ts.name AS to_supplier_name
          FROM cash_transfers t
          LEFT JOIN users fv ON fv.id = t.from_volunteer_id
          LEFT JOIN suppliers fs ON fs.id = t.from_supplier_id
          LEFT JOIN users tv ON tv.id = t.to_volunteer_id
          LEFT JOIN suppliers ts ON ts.id = t.to_supplier_id
          WHERE t.delivery_date = ${selectedDate}
          ORDER BY t.delivery_date DESC, t.id DESC`
      : sql`
          SELECT t.*, fv.name AS from_volunteer_name, fs.name AS from_supplier_name,
                 tv.name AS to_volunteer_name, ts.name AS to_supplier_name
          FROM cash_transfers t
          LEFT JOIN users fv ON fv.id = t.from_volunteer_id
          LEFT JOIN suppliers fs ON fs.id = t.from_supplier_id
          LEFT JOIN users tv ON tv.id = t.to_volunteer_id
          LEFT JOIN suppliers ts ON ts.id = t.to_supplier_id
          WHERE t.delivery_date < CURRENT_DATE
          ORDER BY t.delivery_date DESC, t.id DESC`,
    getSupplierBalances(selectedDate ?? undefined),
    selectedDate
      ? sql`SELECT COALESCE(SUM(total_amount), 0) AS total FROM orders WHERE delivery_date = ${selectedDate}`
      : sql`SELECT COALESCE(SUM(total_amount), 0) AS total FROM orders WHERE delivery_date < CURRENT_DATE`,
    sql`SELECT id, name, email FROM users WHERE is_admin = TRUE AND is_active = TRUE AND email <> '' ORDER BY sort_order, id`,
    selectedDate ? Promise.resolve([]) : getAllRoundsSummary(),
  ])) as [
    User[],
    Supplier[],
    CashTransfer[],
    SupplierBalance[],
    { total: number }[],
    { id: number; name: string; email: string }[],
    RoundSummaryRow[],
  ];

  return (
    <BookkeepingManager
      dates={dates}
      volunteers={volunteers}
      suppliers={suppliers}
      transfers={transfers}
      supplierBalances={supplierBalances}
      isAdmin={!!role?.isAdmin}
      selfUserId={role?.userId ?? 0}
      viewDate={selectedDate}
      ordersTotal={Number(ordersTotal[0]?.total ?? 0)}
      admins={admins}
      roundSummaries={roundSummaries}
      actualKupaAmount={actualKupaAmount}
      previousActualKupaAmount={previousActualKupaAmount}
      expectedByVolunteer={expectedByVolunteer}
    />
  );
}
