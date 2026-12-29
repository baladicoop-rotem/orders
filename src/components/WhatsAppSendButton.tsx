"use client";

import { useState } from "react";

export default function WhatsAppSendButton({
  link,
  label = "שליחה בווטסאפ",
}: {
  link: string;
  label?: string;
}) {
  const [clicked, setClicked] = useState(false);

  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => setClicked(true)}
      className="bg-[#25D366] hover:bg-[#1ebe57] text-white rounded-lg px-3 py-1 text-xs whitespace-nowrap"
    >
      {clicked ? "נפתח ✓" : label}
    </a>
  );
}
