"use client";

import { useState } from "react";
import { btnSecondary } from "./ui";

/** Copies prepared text (for WhatsApp groups, which wa.me can't target). */
export default function CopyButton({ text, label = "העתקה" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={btnSecondary}
      disabled={!text}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "הועתק ✓" : label}
    </button>
  );
}
