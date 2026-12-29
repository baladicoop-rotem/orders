"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RoundType, dateKey } from "@/lib/types";

const input = "w-full border border-stone-300 rounded-lg px-3 py-2";

// Hardcoded rather than window.location.origin so the link copied for customers
// is always the custom domain, even when an admin is signed in via the old
// *.vercel.app deployment URL. Set NEXT_PUBLIC_SITE_URL once a domain exists.
const CUSTOMER_FACING_ORIGIN = process.env.NEXT_PUBLIC_SITE_URL || "https://baladi-orders.vercel.app";

// Local to this quick-fill button only — unlike the shared nextThursday()
// (also used by POST /api/orders as a delivery-date fallback, where "today"
// is the correct answer if today is Thursday), clicking this button ON
// Thursday itself means the admin wants to open for NEXT week, not today.
function nextWeekThursday(): string {
  const d = new Date();
  const day = d.getDay();
  const diff = ((4 - day + 7) % 7) || 7;
  d.setDate(d.getDate() + diff);
  return dateKey(d);
}

function RoundTypeSettings({ roundType }: { roundType: RoundType }) {
  const router = useRouter();
  const [open, setOpen] = useState(roundType.ordering_open);
  const [deliveryDate, setDeliveryDate] = useState(
    roundType.next_delivery_date ? dateKey(roundType.next_delivery_date) : ""
  );
  const [closedMessage, setClosedMessage] = useState(roundType.closed_message || "");
  const [introText, setIntroText] = useState(roundType.intro_text || "");
  const [allowHomeDelivery, setAllowHomeDelivery] = useState(roundType.allow_home_delivery);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);

  const isRegular = roundType.slug === "regular";
  const path = isRegular ? "/" : `/${roundType.slug.replace(/_/g, "-")}`;
  const link = `${CUSTOMER_FACING_ORIGIN}${path}`;

  async function copyLink() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function isThursday(dateStr: string) {
    return !dateStr || new Date(dateStr + "T00:00:00").getDay() === 4;
  }

  async function save() {
    if (isRegular && deliveryDate && !isThursday(deliveryDate)) {
      setMsg("שימו לב: תאריך החלוקה חייב להיות יום חמישי");
      return;
    }
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/admin/round-types/${roundType.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ordering_open: open,
        next_delivery_date: deliveryDate,
        closed_message: closedMessage,
        intro_text: introText,
        allow_home_delivery: allowHomeDelivery,
      }),
    });
    setBusy(false);
    setMsg(res.ok ? "נשמר ✓" : "שגיאה בשמירה");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <section className="bg-white rounded-xl border border-stone-200 p-4 space-y-2">
        <h2 className="font-bold">קישור לשליחה ללקוחות</h2>
        <div className="flex gap-2">
          <input readOnly value={link} onFocus={(e) => e.target.select()} className={input + " text-left"} dir="ltr" />
          <button
            type="button"
            onClick={copyLink}
            className="border border-stone-300 rounded-lg px-3 text-sm hover:bg-stone-50 whitespace-nowrap"
          >
            {copied ? "הועתק ✓" : "העתקה"}
          </button>
        </div>
      </section>

      <section className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
        <h2 className="font-bold">סבב הזמנות</h2>
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} className="w-5 h-5" />
          <span className="font-medium">{open ? "המערכת פתוחה להזמנות" : "המערכת סגורה להזמנות"}</span>
        </label>
        <div>
          <label className="block text-sm mb-1">
            {isRegular ? "תאריך החלוקה הקרוב (יום חמישי)" : "תאריך החלוקה הקרוב"}
          </label>
          <div className="flex gap-2">
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className={input + " max-w-xs"}
            />
            {isRegular && (
              <button
                type="button"
                onClick={() => setDeliveryDate(nextWeekThursday())}
                className="border border-stone-300 rounded-lg px-3 text-sm hover:bg-stone-50 whitespace-nowrap"
              >
                חמישי הקרוב
              </button>
            )}
          </div>
          {isRegular && deliveryDate && !isThursday(deliveryDate) && (
            <p className="text-red-700 text-sm mt-1">התאריך שנבחר אינו יום חמישי</p>
          )}
        </div>
        {isRegular && (
          <p className="text-sm text-stone-500">
            פתיחה אוטומטית: הסבב נפתח אוטומטית כל יום שישי בסביבות השעה 04:00 בבוקר (שעון ישראל).
            לשינוי התזמון יש לערוך את vercel.json ואת src/app/api/cron/auto-open-round/route.ts בקוד.
          </p>
        )}
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={allowHomeDelivery}
            onChange={(e) => setAllowHomeDelivery(e.target.checked)}
            className="w-5 h-5"
          />
          <span className="font-medium">מאפשר משלוח עד הבית (לא רק איסוף)</span>
        </label>
      </section>

      <section className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
        <h2 className="font-bold">טקסטים</h2>
        <div>
          <label className="block text-sm mb-1">טקסט פתיחה בדף הראשי</label>
          <textarea value={introText} onChange={(e) => setIntroText(e.target.value)} rows={4} className={input} />
        </div>
        <div>
          <label className="block text-sm mb-1">הודעה כשהמערכת סגורה</label>
          <textarea value={closedMessage} onChange={(e) => setClosedMessage(e.target.value)} rows={3} className={input} />
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button
          onClick={save}
          disabled={busy}
          className="bg-green-700 hover:bg-green-800 text-white rounded-lg px-6 py-2.5 font-bold disabled:opacity-50"
        >
          {busy ? "שומר..." : "שמירת הגדרות הסבב"}
        </button>
        {msg && <span className="text-sm font-medium">{msg}</span>}
      </div>
    </div>
  );
}

export default function SettingsForm({
  settings,
  roundTypes,
}: {
  settings: Record<string, string>;
  roundTypes: RoundType[];
}) {
  const router = useRouter();
  const [activeRoundId, setActiveRoundId] = useState(roundTypes[0]?.id);
  const [pickupStart, setPickupStart] = useState(settings.pickup_start_time || "19:00");
  const [deliveryRange, setDeliveryRange] = useState(settings.delivery_time_range || "18:00-20:00");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [packagingAmount, setPackagingAmount] = useState(settings.packaging_deduction_amount || "1");
  const [packagingBusy, setPackagingBusy] = useState(false);
  const [packagingMsg, setPackagingMsg] = useState("");

  const activeRound = roundTypes.find((r) => r.id === activeRoundId) || roundTypes[0];

  async function saveTimes() {
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pickup_start_time: pickupStart,
        delivery_time_range: deliveryRange,
      }),
    });
    setBusy(false);
    setMsg(res.ok ? "נשמר ✓" : "שגיאה בשמירה");
    router.refresh();
  }

  async function savePackaging() {
    setPackagingBusy(true);
    setPackagingMsg("");
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packaging_deduction_amount: packagingAmount }),
    });
    setPackagingBusy(false);
    setPackagingMsg(res.ok ? "נשמר ✓" : "שגיאה בשמירה");
    router.refresh();
  }

  return (
    <main className="max-w-2xl">
      <h1 className="text-2xl font-bold mb-4">הגדרות כלליות</h1>

      <div className="flex gap-2 mb-4">
        {roundTypes.map((r) => (
          <button
            key={r.id}
            onClick={() => setActiveRoundId(r.id)}
            className={`rounded-lg px-4 py-1.5 text-sm border ${
              activeRound?.id === r.id
                ? "bg-green-700 text-white border-green-700"
                : "bg-white border-stone-300 hover:bg-stone-50"
            }`}
          >
            {r.name_he}
          </button>
        ))}
      </div>

      {activeRound && <RoundTypeSettings key={activeRound.id} roundType={activeRound} />}

      <div className="mt-4">
        <section className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
          <h2 className="font-bold">זמנים (מופיעים במיילים, משותף לכל הסבבים)</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm mb-1">שעת תחילת איסוף</label>
              <input value={pickupStart} onChange={(e) => setPickupStart(e.target.value)} className={input} />
            </div>
            <div>
              <label className="block text-sm mb-1">טווח שעות משלוח</label>
              <input value={deliveryRange} onChange={(e) => setDeliveryRange(e.target.value)} className={input} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={saveTimes}
              disabled={busy}
              className="bg-green-700 hover:bg-green-800 text-white rounded-lg px-6 py-2.5 font-bold disabled:opacity-50"
            >
              {busy ? "שומר..." : "שמירה"}
            </button>
            {msg && <span className="text-sm font-medium">{msg}</span>}
          </div>
        </section>
      </div>

      <div className="mt-4">
        <section className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
          <h2 className="font-bold">קיזוז אריזה לספק</h2>
          <p className="text-sm text-stone-500">
            הסכום מקוזז אוטומטית מהספק עבור כל יחידה של מוצר שמסומן &quot;כולל אריזה&quot; (ראו טופס מוצר),
            לפי הכמות שהוזמנה בפועל.
          </p>
          <div className="max-w-xs">
            <label className="block text-sm mb-1">סכום קיזוז ליחידה (₪)</label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={packagingAmount}
              onChange={(e) => setPackagingAmount(e.target.value)}
              className={input}
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={savePackaging}
              disabled={packagingBusy}
              className="bg-green-700 hover:bg-green-800 text-white rounded-lg px-6 py-2.5 font-bold disabled:opacity-50"
            >
              {packagingBusy ? "שומר..." : "שמירה"}
            </button>
            {packagingMsg && <span className="text-sm font-medium">{packagingMsg}</span>}
          </div>
        </section>
      </div>
    </main>
  );
}
