"use client";

export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm hover:bg-stone-50"
    >
      🖨️ הדפסה
    </button>
  );
}
