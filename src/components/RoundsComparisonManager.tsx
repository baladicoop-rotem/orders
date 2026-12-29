"use client";

import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatPrice } from "@/lib/types";

export type RoundSummary = {
  date: string; // YYYY-MM-DD
  roundSlug: string;
  orderCount: number;
  totalAmount: number;
};

export type BreakdownRow = {
  date: string;
  name: string;
  value: number;
};

export type CustomerRow = {
  date: string;
  newCustomers: number;
  returningCustomers: number;
};

const ROUND_TYPE_LABELS: Record<string, string> = { all: "הכל", regular: "רגיל", tel_aviv: "תל אביב" };
const RANGE_LABELS: Record<string, string> = { "12": "12 אחרונים", "20": "20 אחרונים", "50": "50 אחרונים", all: "הכל" };
const OTHER_LABEL = "אחר";
const PALETTE = ["#15803d", "#b45309", "#1d4ed8", "#be123c", "#7c3aed", "#0891b2", "#ca8a04", "#4d7c0f"];
const OTHER_COLOR = "#78716c";
const TOP_N = 8;

function shortLabel(dateKey: string, roundSlug: string): string {
  const d = new Date(dateKey);
  const dm = d.toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit" });
  return roundSlug !== "regular" ? `${dm} (ת"א)` : dm;
}

// Groups a long-format {date, name, value}[] into a wide, per-round array
// with one key per top-N name (by total across the whole range) plus an
// "אחר" bucket for everything else — the shape recharts' stacked BarChart expects.
function pivotTopN(rows: BreakdownRow[], dates: string[]) {
  const totalsByName = new Map<string, number>();
  for (const r of rows) totalsByName.set(r.name, (totalsByName.get(r.name) || 0) + r.value);
  const topNames = Array.from(totalsByName.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_N)
    .map(([name]) => name);
  const topSet = new Set(topNames);

  const byDate = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (!byDate.has(r.date)) byDate.set(r.date, new Map());
    const m = byDate.get(r.date)!;
    const key = topSet.has(r.name) ? r.name : OTHER_LABEL;
    m.set(key, (m.get(key) || 0) + r.value);
  }

  let hasOther = false;
  const data = dates.map((date) => {
    const m = byDate.get(date) || new Map();
    const obj: Record<string, string | number> = { date };
    for (const name of topNames) obj[name] = m.get(name) || 0;
    const otherVal = m.get(OTHER_LABEL) || 0;
    if (otherVal > 0) hasOther = true;
    obj[OTHER_LABEL] = otherVal;
    return obj;
  });
  const keys = hasOther ? [...topNames, OTHER_LABEL] : topNames;
  return { data, keys };
}

function trendBadge(current: number, previous: number | undefined) {
  if (previous === undefined || previous === 0) return null;
  const pct = ((current - previous) / previous) * 100;
  const up = pct >= 0;
  return (
    <span className={`text-xs font-medium ${up ? "text-green-700" : "text-red-700"}`}>
      {up ? "▲" : "▼"} {Math.abs(pct).toFixed(0)}%
    </span>
  );
}

export default function RoundsComparisonManager({
  rounds,
  categoryRows,
  supplierRows,
  volunteerRows,
  pickupRows,
  customerRows,
  roundType,
  range,
}: {
  rounds: RoundSummary[];
  categoryRows: BreakdownRow[];
  supplierRows: BreakdownRow[];
  volunteerRows: BreakdownRow[];
  pickupRows: BreakdownRow[];
  customerRows: CustomerRow[];
  roundType: string;
  range: string;
}) {
  const router = useRouter();
  const dates = rounds.map((r) => r.date);
  const labelByDate = new Map(rounds.map((r) => [r.date, shortLabel(r.date, r.roundSlug)]));
  const tickFormatter = (d: string) => labelByDate.get(d) || d;

  const navigate = (nextRoundType: string, nextRange: string) => {
    router.push(`/woadmin/reports/rounds-comparison?roundType=${nextRoundType}&range=${nextRange}`);
  };

  const trendData = rounds.map((r) => ({
    date: r.date,
    orderCount: r.orderCount,
    totalAmount: r.totalAmount,
    avgOrderValue: r.orderCount ? r.totalAmount / r.orderCount : 0,
  }));

  const roundCount = rounds.length;
  const totalOrders = rounds.reduce((s, r) => s + r.orderCount, 0);
  const totalRevenue = rounds.reduce((s, r) => s + r.totalAmount, 0);
  const avgOrders = roundCount ? totalOrders / roundCount : 0;
  const avgRevenue = roundCount ? totalRevenue / roundCount : 0;
  const avgOrderValue = totalOrders ? totalRevenue / totalOrders : 0;
  const last = rounds[rounds.length - 1];
  const prev = rounds[rounds.length - 2];

  const categoryPivot = pivotTopN(categoryRows, dates);
  const supplierPivot = pivotTopN(supplierRows, dates);
  const volunteerPivot = pivotTopN(volunteerRows, dates);
  const pickupPivot = pivotTopN(pickupRows, dates);
  const customerData = customerRows.map((r) => ({
    date: r.date,
    "לקוחות חדשים": r.newCustomers,
    "לקוחות חוזרים": r.returningCustomers,
  }));

  const chartColor = (i: number, key: string) => (key === OTHER_LABEL ? OTHER_COLOR : PALETTE[i % PALETTE.length]);

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h1 className="text-2xl font-bold">השוואת סבבים</h1>
        <div className="flex gap-2">
          <select
            value={roundType}
            onChange={(e) => navigate(e.target.value, range)}
            className="border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white"
          >
            {Object.entries(ROUND_TYPE_LABELS).map(([v, label]) => (
              <option key={v} value={v}>{label}</option>
            ))}
          </select>
          <select
            value={range}
            onChange={(e) => navigate(roundType, e.target.value)}
            className="border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white"
          >
            {Object.entries(RANGE_LABELS).map(([v, label]) => (
              <option key={v} value={v}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 mb-6">
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">מספר סבבים בטווח</p>
          <p className="text-lg font-bold">{roundCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">ממוצע הזמנות לסבב</p>
          <p className="text-lg font-bold">
            {avgOrders.toFixed(1)} {last && trendBadge(last.orderCount, prev?.orderCount)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">ממוצע הכנסה לסבב</p>
          <p className="text-lg font-bold">
            {formatPrice(avgRevenue)} {last && trendBadge(last.totalAmount, prev?.totalAmount)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">שווי הזמנה ממוצע</p>
          <p className="text-lg font-bold">{formatPrice(avgOrderValue)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">סה&quot;כ בטווח</p>
          <p className="text-lg font-bold">{formatPrice(totalRevenue)}</p>
        </div>
      </div>

      <ChartSection title="מספר הזמנות לסבב">
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={trendData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
            <XAxis dataKey="date" tickFormatter={tickFormatter} fontSize={12} />
            <YAxis fontSize={12} />
            <Tooltip
              labelFormatter={(label) => tickFormatter(String(label))}
              formatter={(value) => [String(value), "הזמנות"]}
            />
            <Bar dataKey="orderCount" name="הזמנות" fill={PALETTE[0]} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartSection>

      <ChartSection title="סה&quot;כ הזמנות בכסף לסבב">
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={trendData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
            <XAxis dataKey="date" tickFormatter={tickFormatter} fontSize={12} />
            <YAxis fontSize={12} />
            <Tooltip
              labelFormatter={(label) => tickFormatter(String(label))}
              formatter={(value) => [formatPrice(Number(value)), "סה\"כ"]}
            />
            <Bar dataKey="totalAmount" name="סה&quot;כ" fill={PALETTE[2]} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartSection>

      <ChartSection title="שווי הזמנה ממוצע לסבב">
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={trendData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
            <XAxis dataKey="date" tickFormatter={tickFormatter} fontSize={12} />
            <YAxis fontSize={12} />
            <Tooltip
              labelFormatter={(label) => tickFormatter(String(label))}
              formatter={(value) => [formatPrice(Number(value)), "ממוצע"]}
            />
            <Line type="monotone" dataKey="avgOrderValue" name="ממוצע" stroke={PALETTE[3]} strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </ChartSection>

      <StackedChartSection
        title="סה&quot;כ הזמנות בכסף לפי קטגוריה"
        pivot={categoryPivot}
        tickFormatter={tickFormatter}
        chartColor={chartColor}
        valueFormatter={formatPrice}
      />

      <StackedChartSection
        title="סה&quot;כ הזמנות בכסף לפי ספק"
        pivot={supplierPivot}
        tickFormatter={tickFormatter}
        chartColor={chartColor}
        valueFormatter={formatPrice}
      />

      <StackedChartSection
        title="סה&quot;כ שווי הזמנות לפי מתנדב/ת"
        pivot={volunteerPivot}
        tickFormatter={tickFormatter}
        chartColor={chartColor}
        valueFormatter={formatPrice}
      />

      <StackedChartSection
        title="מספר הזמנות לפי נקודת איסוף"
        pivot={pickupPivot}
        tickFormatter={tickFormatter}
        chartColor={chartColor}
        valueFormatter={(v) => String(v)}
      />

      <ChartSection title="לקוחות חדשים מול חוזרים">
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={customerData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
            <XAxis dataKey="date" tickFormatter={tickFormatter} fontSize={12} />
            <YAxis fontSize={12} />
            <Tooltip labelFormatter={(label) => tickFormatter(String(label))} />
            <Legend />
            <Bar dataKey="לקוחות חדשים" stackId="c" fill="#1d4ed8" />
            <Bar dataKey="לקוחות חוזרים" stackId="c" fill="#15803d" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartSection>
    </main>
  );
}

function ChartSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-xl font-bold mb-3 border-b-2 border-green-700 pb-1">{title}</h2>
      <div className="bg-white rounded-xl border border-stone-200 p-4">{children}</div>
    </section>
  );
}

function StackedChartSection({
  title,
  pivot,
  tickFormatter,
  chartColor,
  valueFormatter,
}: {
  title: string;
  pivot: { data: Record<string, string | number>[]; keys: string[] };
  tickFormatter: (d: string) => string;
  chartColor: (i: number, key: string) => string;
  valueFormatter: (v: number) => string;
}) {
  if (!pivot.keys.length) {
    return (
      <ChartSection title={title}>
        <p className="text-stone-400 text-center py-8">אין עדיין נתונים</p>
      </ChartSection>
    );
  }
  return (
    <ChartSection title={title}>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={pivot.data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
          <XAxis dataKey="date" tickFormatter={tickFormatter} fontSize={12} />
          <YAxis fontSize={12} />
          <Tooltip
            labelFormatter={(label) => tickFormatter(String(label))}
            formatter={(value) => valueFormatter(Number(value))}
          />
          <Legend />
          {pivot.keys.map((key, i) => (
            <Bar
              key={key}
              dataKey={key}
              stackId="s"
              fill={chartColor(i, key)}
              radius={i === pivot.keys.length - 1 ? [4, 4, 0, 0] : undefined}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartSection>
  );
}
