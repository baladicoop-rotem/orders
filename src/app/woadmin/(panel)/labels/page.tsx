import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { ROUND_DATE_COOKIE, dateKey, formatPrice, resolveRoundDateParam, roundDateLabel } from "@/lib/types";
import PrintButton from "@/components/PrintButton";
import RoundDateSelect from "@/components/RoundDateSelect";

export const dynamic = "force-dynamic";

// Fixed display order for label items, matching how items are physically
// grouped/packed for handout; anything outside this list (or with no
// category) sorts to the end.
const CATEGORY_ORDER = [
  "שמן וזיתים",
  "תבשילים ביתיים",
  "גבינות וסלטים",
  "לחמים ומאפים מלוחים",
  "מתוקים ביתיים",
  "תבלינים, אגוזים ופירות יבשים",
  "ירקות בלדי",
  "פירות",
];

// A plain item-count threshold isn't enough to predict whether a list fits
// the label's fixed physical height: a "meal" (ארוחות) order's item names
// run much longer than a typical product's, wrapping to extra lines at the
// same font-size, and a pickup point's ריכוז summary can list many more
// distinct products than any single order. Both silently overflowed past
// label-cell's `overflow: hidden` before this existed. Instead, estimate how
// much text needs to fit — item count plus each name's length, weighting
// names likely to wrap onto a second line — and pick the smallest
// font-size/column combination that should hold it, falling back to denser
// tiers only as needed so a short list still gets today's larger, more
// readable one-column layout.
const WRAP_LENGTH_THRESHOLD = 18; // roughly where a name starts wrapping to a 2nd line at the base font-size
type LabelSizeTier = { maxWeight: number; className: string };
const LABEL_SIZE_TIERS: LabelSizeTier[] = [
  { maxWeight: 260, className: "label-items--cols1" },
  { maxWeight: 520, className: "label-items--cols2" },
  { maxWeight: 800, className: "label-items--cols2-sm" },
  { maxWeight: Infinity, className: "label-items--cols3-sm" },
];

function itemWeight(name: string, perItemOverhead: number): number {
  return perItemOverhead + name.length + (name.length > WRAP_LENGTH_THRESHOLD ? name.length : 0);
}

function labelItemsClassName(names: string[], perItemOverhead: number): string {
  const weight = names.reduce((sum, name) => sum + itemWeight(name, perItemOverhead), 0);
  return LABEL_SIZE_TIERS.find((t) => weight <= t.maxWeight)!.className;
}

// Pickup-point summary (ריכוז) labels never use the small-font tiers. If the
// items don't fit in the regular 2-column size, they continue on further
// labels. Each label but the last ends with "המשך בדף הבא", and each label
// but the first starts with "המשך מהדף הקודם של <point>". The budget is a bit
// under the cols2 tier's limit to leave room for those continuation lines.
const SUMMARY_ITEM_OVERHEAD = 6;
const SUMMARY_SPLIT_BUDGET = 480;

function splitSummaryItems<T extends { product_name_he: string }>(items: T[]): T[][] {
  const total = items.reduce((sum, i) => sum + itemWeight(i.product_name_he, SUMMARY_ITEM_OVERHEAD), 0);
  if (total <= LABEL_SIZE_TIERS[1].maxWeight) return [items];
  const chunks: T[][] = [[]];
  let weight = 0;
  for (const item of items) {
    const w = itemWeight(item.product_name_he, SUMMARY_ITEM_OVERHEAD);
    if (weight + w > SUMMARY_SPLIT_BUDGET && chunks[chunks.length - 1].length) {
      chunks.push([]);
      weight = 0;
    }
    chunks[chunks.length - 1].push(item);
    weight += w;
  }
  return chunks;
}

function categoryRank(name: string | null): number {
  const idx = name ? CATEGORY_ORDER.indexOf(name) : -1;
  return idx === -1 ? CATEGORY_ORDER.length : idx;
}

function sortByCategory<T extends { category_name: string | null; product_name_he: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const r = categoryRank(a.category_name) - categoryRank(b.category_name);
    return r !== 0 ? r : a.product_name_he.localeCompare(b.product_name_he, "he");
  });
}

type OrderRow = {
  id: number;
  order_number: number;
  customer_name: string;
  phone: string;
  notes: string;
  total_amount: string | number;
  is_home_delivery: boolean;
  delivery_address: string;
  pickup_name: string | null;
  pickup_address: string | null;
  pickup_phone: string | null;
  pickup_point_id: number | null;
};

export default async function LabelsPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  const dates = (await sql`
    SELECT DISTINCT o.delivery_date, r.slug AS round_slug
    FROM orders o JOIN round_types r ON r.id = o.round_type_id
    WHERE o.delivery_date IS NOT NULL
    ORDER BY o.delivery_date DESC LIMIT 20`) as { delivery_date: string; round_slug: string }[];
  const cookieDate = cookies().get(ROUND_DATE_COOKIE)?.value;
  const selectedDate = resolveRoundDateParam(searchParams.date, cookieDate, dates);
  const selectedRoundSlug = dates.find((d) => dateKey(d.delivery_date) === selectedDate)?.round_slug || "regular";

  if (!selectedDate) {
    return (
      <main>
        <h1 className="text-2xl font-bold mb-4">מדבקות</h1>
        <p className="text-stone-500">אין עדיין הזמנות במערכת.</p>
      </main>
    );
  }

  const [orders, pickupItemTotals, pickupOrderTotals] = await Promise.all([
    sql`
      SELECT o.id, o.order_number, o.customer_name, o.phone, o.notes, o.total_amount,
             o.is_home_delivery, o.delivery_address, p.neighborhood AS pickup_name,
             p.address AS pickup_address, p.phone AS pickup_phone, o.pickup_point_id
      FROM orders o
      LEFT JOIN pickup_points p ON o.pickup_point_id = p.id
      WHERE o.delivery_date = ${selectedDate}
      ORDER BY o.pickup_point_id NULLS LAST, o.order_number`,
    sql`
      SELECT o.pickup_point_id, COALESCE(NULLIF(p.short_name_he, ''), oi.product_name_he) AS product_name_he,
             c.name_he AS category_name, SUM(oi.quantity)::int AS total_qty
      FROM order_items oi
      JOIN orders o ON oi.order_id = o.id
      LEFT JOIN products p ON oi.product_id = p.id
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE o.delivery_date = ${selectedDate} AND o.is_home_delivery = FALSE AND o.pickup_point_id IS NOT NULL
      GROUP BY o.pickup_point_id, COALESCE(NULLIF(p.short_name_he, ''), oi.product_name_he), c.name_he`,
    sql`
      SELECT pickup_point_id, COUNT(*)::int AS order_count, SUM(total_amount) AS total_amount
      FROM orders
      WHERE delivery_date = ${selectedDate} AND is_home_delivery = FALSE AND pickup_point_id IS NOT NULL
      GROUP BY pickup_point_id`,
  ]) as [OrderRow[], { pickup_point_id: number; product_name_he: string; category_name: string | null; total_qty: number }[], { pickup_point_id: number; order_count: number; total_amount: string | number }[]];

  const itemsByOrder = new Map<
    number,
    { product_name_he: string; category_name: string | null; quantity: number; unit_price: number }[]
  >();
  if (orders.length) {
    const items = (await sql`
      SELECT oi.order_id, COALESCE(NULLIF(p.short_name_he, ''), oi.product_name_he) AS product_name_he,
             c.name_he AS category_name, oi.quantity, oi.unit_price
      FROM order_items oi
      LEFT JOIN products p ON oi.product_id = p.id
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE oi.order_id = ANY(${orders.map((o) => o.id)}) ORDER BY oi.id`) as {
      order_id: number;
      product_name_he: string;
      category_name: string | null;
      quantity: number;
      unit_price: string | number;
    }[];
    for (const it of items) {
      if (!itemsByOrder.has(it.order_id)) itemsByOrder.set(it.order_id, []);
      itemsByOrder.get(it.order_id)!.push({ ...it, unit_price: Number(it.unit_price) });
    }
    for (const orderId of Array.from(itemsByOrder.keys())) {
      itemsByOrder.set(orderId, sortByCategory(itemsByOrder.get(orderId)!));
    }
  }

  // One consolidated "how much of each product" label per pickup point, so
  // whoever preps that point sees the total to set aside without having to
  // add up every individual order label by hand.
  const pickupInfoById = new Map<number, { name: string; address: string; phone: string }>();
  for (const o of orders) {
    if (o.pickup_point_id && o.pickup_name && !pickupInfoById.has(o.pickup_point_id)) {
      pickupInfoById.set(o.pickup_point_id, {
        name: o.pickup_name,
        address: o.pickup_address || "",
        phone: o.pickup_phone || "",
      });
    }
  }
  type PickupSummary = {
    pickupPointId: number;
    pickupName: string;
    pickupAddress: string;
    pickupPhone: string;
    items: { product_name_he: string; category_name: string | null; total_qty: number }[];
    orderCount: number;
    totalAmount: number;
  };
  const pickupSummaries = new Map<number, PickupSummary>();
  for (const r of pickupItemTotals) {
    if (!pickupSummaries.has(r.pickup_point_id)) {
      const info = pickupInfoById.get(r.pickup_point_id);
      pickupSummaries.set(r.pickup_point_id, {
        pickupPointId: r.pickup_point_id,
        pickupName: info?.name || "",
        pickupAddress: info?.address || "",
        pickupPhone: info?.phone || "",
        items: [],
        orderCount: 0,
        totalAmount: 0,
      });
    }
    pickupSummaries.get(r.pickup_point_id)!.items.push({
      product_name_he: r.product_name_he,
      category_name: r.category_name,
      total_qty: r.total_qty,
    });
  }
  for (const r of pickupOrderTotals) {
    const s = pickupSummaries.get(r.pickup_point_id);
    if (s) {
      s.orderCount = r.order_count;
      s.totalAmount = Number(r.total_amount);
    }
  }
  for (const s of Array.from(pickupSummaries.values())) {
    s.items = sortByCategory(s.items);
  }

  // Flatten into one list of label cells, inserting each pickup point's
  // summary cell right before the first order label for that point (orders
  // are already sorted by pickup_point_id, so this is a single pass).
  type Cell =
    | {
        kind: "summary";
        summary: PickupSummary;
        items: PickupSummary["items"];
        part: number;
        partCount: number;
      }
    | {
        kind: "order";
        order: OrderRow;
        items: { product_name_he: string; category_name: string | null; quantity: number; unit_price: number }[];
      };
  const cells: Cell[] = [];
  let lastPickupId: number | null = -1;
  for (const o of orders) {
    if (!o.is_home_delivery && o.pickup_point_id !== lastPickupId) {
      lastPickupId = o.pickup_point_id;
      const summary = o.pickup_point_id ? pickupSummaries.get(o.pickup_point_id) : undefined;
      if (summary) {
        const chunks = splitSummaryItems(summary.items);
        chunks.forEach((chunk, part) =>
          cells.push({ kind: "summary", summary, items: chunk, part, partCount: chunks.length })
        );
      }
    }
    cells.push({ kind: "order", order: o, items: itemsByOrder.get(o.id) || [] });
  }

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4 no-print">
        <h1 className="text-2xl font-bold">מדבקות — {roundDateLabel(selectedDate, selectedRoundSlug)}</h1>
        <div className="flex gap-2">
          <RoundDateSelect
            value={selectedDate}
            basePath="/woadmin/labels"
            options={dates.map((d) => ({
              value: dateKey(d.delivery_date),
              label: roundDateLabel(dateKey(d.delivery_date), d.round_slug),
            }))}
          />
          <PrintButton />
        </div>
      </div>

      <p className="mb-4 no-print text-stone-500 text-sm">
        {cells.length} מדבקות — {Math.ceil(cells.length / 4)} דפי A4 (4 מדבקות בדף, 105×148.5 מ&quot;מ), כולל מדבקות ריכוז לפי נקודת איסוף
      </p>

      {!orders.length && <p className="text-stone-400 no-print">אין הזמנות לסבב זה</p>}

      <div className="labels-grid">
        {cells.map((cell) => {
          if (cell.kind === "summary") {
            const s = cell.summary;
            const isFirst = cell.part === 0;
            const isLast = cell.part === cell.partCount - 1;
            return (
              <div key={`summary-${s.pickupPointId}-${cell.part}`} className="label-cell label-cell--summary">
                {isFirst ? (
                  <>
                    <div className="label-header">
                      <span className="label-name">ריכוז: {s.pickupName}</span>
                    </div>
                    {(s.pickupAddress || s.pickupPhone) && (
                      <div className="label-address">
                        {s.pickupAddress}
                        {s.pickupAddress && s.pickupPhone && " · "}
                        {s.pickupPhone && <span dir="ltr">{s.pickupPhone}</span>}
                      </div>
                    )}
                    <div className="label-address">
                      {s.orderCount} הזמנות · סה&quot;כ <span className="label-total-inline">{formatPrice(s.totalAmount)}</span>
                    </div>
                  </>
                ) : (
                  <div className="label-continued">המשך מהדף הקודם של {s.pickupName}</div>
                )}
                <div
                  className={`label-items ${
                    cell.partCount > 1
                      ? "label-items--cols2"
                      : labelItemsClassName(cell.items.map((i) => i.product_name_he), SUMMARY_ITEM_OVERHEAD)
                  }`}
                >
                  {cell.items.map((i, idx) => (
                    <div key={idx} className="label-item">
                      {i.total_qty}× {i.product_name_he}
                    </div>
                  ))}
                </div>
                {!isLast && <div className="label-continued label-continued--next">המשך בדף הבא</div>}
              </div>
            );
          }
          const { order: o, items } = cell;
          return (
            <div key={o.id} className="label-cell">
              <div className="label-header">
                <span className="label-order-num">#{o.order_number}</span>
                <span className="label-name">{o.customer_name}</span>
              </div>
              <div className="label-address">
                {o.is_home_delivery ? o.delivery_address : o.pickup_name || ""}
              </div>
              <div className="label-phone" dir="ltr">{o.phone}</div>
              <div className={`label-items ${labelItemsClassName(items.map((i) => i.product_name_he), 14)}`}>
                {items.map((i, idx) => (
                  <div key={idx} className="label-item">
                    {i.quantity}× {i.product_name_he} — {formatPrice(i.quantity * i.unit_price)}
                  </div>
                ))}
              </div>
              <div className="label-footer">
                <span className="label-total">לתשלום: {formatPrice(Number(o.total_amount))}</span>
                {o.notes && <span className="label-notes">{o.notes}</span>}
              </div>
            </div>
          );
        })}
      </div>

      <style>{`
        .labels-grid {
          display: grid;
          grid-template-columns: repeat(2, 105mm);
          grid-auto-rows: 148.5mm;
        }
        .label-cell {
          border: 1px dashed #ccc;
          box-sizing: border-box;
          padding: 5mm;
          display: flex;
          flex-direction: column;
          gap: 2.5mm;
          overflow: hidden;
          font-size: 16px;
          line-height: 1.3;
        }
        .label-header {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: 3mm;
        }
        .label-order-num {
          color: #888;
          font-size: 13px;
        }
        .label-name {
          font-weight: 700;
          font-size: 22px;
        }
        .label-address {
          font-size: 18px;
        }
        .label-phone {
          font-size: 18px;
          text-align: right;
        }
        .label-items {
          flex: 1;
          font-size: 16px;
          color: #333;
          overflow: hidden;
          column-gap: 3mm;
          column-fill: auto;
        }
        .label-item {
          break-inside: avoid;
        }
        /* Graduated font-size/column tiers picked by labelItemsClassName()
           based on estimated text volume — denser content shrinks and gains
           columns instead of silently overflowing past label-cell's
           overflow:hidden. */
        .label-items--cols1 {
          column-count: 1;
        }
        .label-items--cols2 {
          column-count: 2;
        }
        .label-items--cols2-sm {
          column-count: 2;
          font-size: 13px;
          line-height: 1.15;
        }
        .label-items--cols3-sm {
          column-count: 3;
          column-gap: 2mm;
          font-size: 11px;
          line-height: 1.1;
        }
        .label-cell--summary {
          border: 2px solid #15803d;
          background: #f0fdf4;
        }
        .label-continued {
          font-weight: 700;
          font-size: 18px;
        }
        .label-continued--next {
          border-top: 1px solid #ddd;
          padding-top: 2mm;
          text-align: left;
        }
        .label-footer {
          border-top: 1px solid #ddd;
          padding-top: 2mm;
        }
        .label-total {
          font-weight: 700;
          font-size: 19px;
          display: block;
        }
        .label-total-inline {
          font-weight: 700;
        }
        .label-notes {
          font-size: 14px;
          color: #555;
          display: block;
        }
        @media print {
          @page {
            size: A4;
            margin: 0;
          }
          .labels-grid {
            grid-auto-rows: 148.5mm;
          }
          .label-cell {
            break-inside: avoid;
          }
          /* Neutralize the shared admin layout's max-width/padding so the
             2x2 grid lines up exactly with real A4 label sheets. */
          .max-w-5xl {
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>
    </main>
  );
}
