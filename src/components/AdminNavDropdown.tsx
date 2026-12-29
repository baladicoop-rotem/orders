"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

export default function AdminNavDropdown({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="hover:underline">
        {label} ▾
      </button>
      {open && (
        <div className="absolute right-0 mt-2 bg-white text-stone-800 rounded-lg shadow-lg border border-stone-200 py-1 min-w-[160px] z-10">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="block px-4 py-2 text-sm hover:bg-stone-100"
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
