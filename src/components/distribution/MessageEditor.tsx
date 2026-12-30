"use client";

// A prepared group message the sender can edit, copy, and then open the
// week's WhatsApp group to paste it (wa.me can't target a group).
import { useState } from "react";

export default function MessageEditor({ initial, groupLink, rows = 7 }: { initial: string; groupLink: string; rows?: number }) {
  const [text, setText] = useState(initial);
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={rows}
        className="border border-stone-300 rounded-lg p-2 text-sm w-full bg-white"
      />
      <div className="flex gap-2 flex-wrap">
        <button
          className="bg-teal-700 hover:bg-teal-800 text-white rounded-lg px-4 py-1.5 text-sm"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "הועתק ✓" : "העתקה"}
        </button>
        {groupLink && (
          <a href={groupLink} target="_blank" rel="noreferrer" className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm bg-white hover:bg-stone-50">
            פתיחת קבוצת השבוע
          </a>
        )}
      </div>
    </div>
  );
}
