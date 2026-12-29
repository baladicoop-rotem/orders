"use client";

import { useState } from "react";
import { formatPrice } from "@/lib/types";

export default function WhatsAppReminderRow({
  orderNumber,
  customerName,
  phone,
  destination,
  totalAmount,
  link,
}: {
  orderNumber: number;
  customerName: string;
  phone: string;
  destination: string;
  totalAmount: number;
  link: string;
}) {
  const [clicked, setClicked] = useState(false);

  return (
    <tr className={`border-t border-stone-100 ${clicked ? "opacity-40" : ""}`}>
      <td className="p-3 font-semibold">{orderNumber}</td>
      <td className="p-3">{customerName}</td>
      <td className="p-3" dir="ltr">{phone}</td>
      <td className="p-3">{destination}</td>
      <td className="p-3 whitespace-nowrap">{formatPrice(totalAmount)}</td>
      <td className="p-3">
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setClicked(true)}
          className="bg-[#25D366] hover:bg-[#1ebe57] text-white rounded-lg px-3 py-1 text-xs whitespace-nowrap"
        >
          {clicked ? "נפתח ✓" : "שליחה בווטסאפ"}
        </a>
      </td>
    </tr>
  );
}
