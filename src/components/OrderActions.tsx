"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function OrderActions({
  orderId,
  confirmationSentAt,
  reminderSentAt,
  hasEmail,
  whatsappReminderLink,
  isAdmin,
}: {
  orderId: number;
  confirmationSentAt: string | null;
  reminderSentAt: string | null;
  hasEmail: boolean;
  whatsappReminderLink: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  if (!isAdmin) {
    return (
      <section className="bg-white rounded-xl border border-stone-200 p-4 space-y-2 no-print text-sm">
        <p className="text-stone-500">
          {confirmationSentAt ? "אישור נשלח ✓ " : ""}
          {reminderSentAt ? "תזכורת נשלחה ✓" : ""}
        </p>
      </section>
    );
  }

  async function deleteOrder() {
    if (!confirm("למחוק את ההזמנה לגמרי? הפעולה אינה הפיכה.")) return;
    setBusy("delete");
    setMsg("");
    const res = await fetch(`/api/admin/orders/${orderId}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/woadmin");
    } else {
      setBusy("");
      setMsg("מחיקת ההזמנה נכשלה");
    }
  }

  async function sendEmail(type: "confirmation" | "reminder") {
    if (!confirm(type === "confirmation" ? "לשלוח מייל אישור ללקוח/ה?" : "לשלוח מייל תזכורת ללקוח/ה?")) return;
    setBusy(type);
    setMsg("");
    const res = await fetch(`/api/admin/orders/${orderId}/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (res.ok) {
      setMsg("המייל נשלח ✓");
      router.refresh();
    } else setMsg(data.error || "שליחת המייל נכשלה");
  }

  return (
    <section className="bg-white rounded-xl border border-stone-200 p-4 space-y-4 no-print">
      <div>
        <h2 className="font-bold mb-2">מיילים</h2>
        <div className="flex gap-2 flex-wrap items-center">
          <button
            onClick={() => sendEmail("confirmation")}
            disabled={busy !== "" || !hasEmail}
            className="bg-blue-700 hover:bg-blue-800 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
          >
            {busy === "confirmation" ? "שולח..." : "שליחת מייל אישור"}
          </button>
          <button
            onClick={() => sendEmail("reminder")}
            disabled={busy !== "" || !hasEmail}
            className="bg-purple-700 hover:bg-purple-800 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
          >
            {busy === "reminder" ? "שולח..." : "שליחת מייל תזכורת"}
          </button>
          {whatsappReminderLink && (
            <a
              href={whatsappReminderLink}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (!confirm("לשלוח תזכורת בווטסאפ ללקוח/ה?")) e.preventDefault();
              }}
              className="bg-[#25D366] hover:bg-[#1ebe57] text-white rounded-lg px-4 py-1.5 text-sm"
            >
              שליחת תזכורת בווטסאפ
            </a>
          )}
          <span className="text-xs text-stone-500">
            {confirmationSentAt ? "אישור נשלח ✓ " : ""}
            {reminderSentAt ? "תזכורת נשלחה ✓" : ""}
          </span>
        </div>
      </div>

      {msg && <p className="text-sm font-medium">{msg}</p>}

      <div className="border-t border-stone-100 pt-4">
        <button
          onClick={deleteOrder}
          disabled={busy !== ""}
          className="text-red-600 hover:underline text-sm disabled:opacity-50"
        >
          {busy === "delete" ? "מוחק..." : "מחיקת ההזמנה"}
        </button>
      </div>
    </section>
  );
}
