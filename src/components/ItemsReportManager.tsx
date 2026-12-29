"use client";

import { useState } from "react";
import Link from "next/link";
import { roundDateLabel } from "@/lib/types";
import PrintButton from "./PrintButton";
import RoundDateSelect from "./RoundDateSelect";

export type ItemGroup = {
  productNameHe: string;
  productNameAr: string;
  totalQty: number;
  rows: {
    orderId: number;
    orderNumber: number;
    customerName: string;
    phone: string;
    quantity: number;
    destination: string;
  }[];
};

export default function ItemsReportManager({
  dates,
  selectedDate,
  groups,
}: {
  dates: { date: string; roundSlug: string }[];
  selectedDate: string;
  groups: ItemGroup[];
}) {
  const [query, setQuery] = useState("");
  const search = query.trim();
  const matchedGroups = search
    ? groups.filter((g) => g.productNameHe.includes(search) || g.productNameAr.includes(search))
    : groups;
  const selectedRoundSlug = dates.find((d) => d.date === selectedDate)?.roundSlug || "regular";

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4 no-print">
        <h1 className="text-2xl font-bold">דו&quot;ח לפי מוצר — {roundDateLabel(selectedDate, selectedRoundSlug)}</h1>
        <div className="flex gap-2 flex-wrap">
          <RoundDateSelect
            value={selectedDate}
            basePath="/woadmin/reports/items"
            options={dates.map((d) => ({ value: d.date, label: roundDateLabel(d.date, d.roundSlug) }))}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש מוצר..."
            className="border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white w-auto min-w-[160px]"
          />
          <PrintButton />
        </div>
      </div>

      {search && !matchedGroups.length && (
        <p className="text-stone-400">לא נמצאו מוצרים התואמים לחיפוש</p>
      )}
      {!groups.length && <p className="text-stone-400">אין הזמנות בסבב זה</p>}

      <div className="space-y-6">
        {matchedGroups.map((g) => (
          <section key={g.productNameHe}>
            <h2 className="font-bold border-b border-stone-300 pb-1 mb-2 flex items-baseline gap-2 flex-wrap">
              <span>{g.productNameHe}</span>
              {g.productNameAr && <span className="text-stone-500 font-normal">{g.productNameAr}</span>}
              <span className="text-stone-500 font-normal">
                · {g.rows.length} הזמנות · סה&quot;כ {g.totalQty} יח&apos;
              </span>
            </h2>
            <table className="w-full text-sm bg-white rounded-xl border border-stone-200">
              <thead className="bg-stone-50 text-right">
                <tr>
                  <th className="p-2">שם</th>
                  <th className="p-2">טלפון</th>
                  <th className="p-2">יעד</th>
                  <th className="p-2 w-20">כמות</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r, i) => (
                  <tr key={i} className="border-t border-stone-100">
                    <td className="p-2">
                      <Link href={`/woadmin/orders/${r.orderId}`} className="text-green-700 hover:underline">
                        {r.customerName}
                      </Link>
                    </td>
                    <td className="p-2" dir="ltr">{r.phone}</td>
                    <td className="p-2">{r.destination}</td>
                    <td className="p-2 font-bold">{r.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </main>
  );
}
