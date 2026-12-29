"use client";

// The thank-you page's order summary (spec 3.4). It comes from the submit
// response, kept in sessionStorage by CheckoutForm, so the page never looks
// an order up by its (guessable) number.
import { useEffect, useState } from "react";
import { formatPickupDate, formatPrice } from "@/lib/format";
import { LAST_ORDER_KEY } from "./CheckoutForm";

type Summary = {
  orderNumber: number;
  pickupDate: string;
  pickupHours: string;
  lines: { key: string; name: string; quantity: number; lineTotal: number }[];
  surcharge: number;
  total: number;
  balance: { label: string; amount: number } | null;
  updated: boolean;
};

export default function LastOrderSummary({ orderNumber }: { orderNumber: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY) || "null");
      if (s && String(s.orderNumber) === orderNumber) setSummary(s);
    } catch {}
  }, [orderNumber]);

  if (!summary) return null;
  return (
    <div className="text-right mt-6 border-t border-olive-200 pt-4">
      <p className="mb-2">
        איסוף ב{formatPickupDate(summary.pickupDate)}
        {summary.pickupHours ? ` (${summary.pickupHours})` : ""}. פרטי ההגעה יפורסמו בקבוצת הווטסאפ של השבוע.
      </p>
      <ul className="text-sm divide-y divide-olive-50">
        {summary.lines.map((l) => (
          <li key={l.key} className="py-1 flex justify-between gap-2">
            <span>
              {l.name} × {l.quantity}
            </span>
            <span>{formatPrice(l.lineTotal)}</span>
          </li>
        ))}
        {summary.surcharge > 0 && (
          <li className="py-1 flex justify-between gap-2">
            <span>תוספת — לא משתתף/ת בתורנות</span>
            <span>{formatPrice(summary.surcharge)}</span>
          </li>
        )}
      </ul>
      <div className="flex justify-between font-bold mt-2">
        <span>סכום ההזמנה</span>
        <span>{formatPrice(summary.total)}</span>
      </div>
      {summary.balance && (
        <div className="flex justify-between font-bold">
          <span>{summary.balance.label}</span>
          <span>{formatPrice(summary.balance.amount)}</span>
        </div>
      )}
    </div>
  );
}
