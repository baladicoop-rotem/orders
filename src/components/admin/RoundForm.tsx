"use client";

// Create or edit a round (spec 4.1). Times are Israel-local datetime-local
// values; the server converts them. Changing the pickup date of a new round
// moves the default closing and opening times along with it.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { closeDateFor } from "@/lib/domain";
import type { RoundDraft, WeeklySupplier } from "@/lib/rounds";
import { WEEKDAYS_HE } from "@/lib/format";
import { api, btnPrimary, inputCls, labelCls } from "./ui";

export default function RoundForm({
  roundId,
  initial,
  weeklySuppliers,
  openDow,
  openTime,
  readOnly,
}: {
  roundId?: number;
  initial: RoundDraft;
  weeklySuppliers: WeeklySupplier[];
  openDow: number;
  openTime: string;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [d, setD] = useState<RoundDraft>(initial);
  const [autoOpen, setAutoOpen] = useState(Boolean(initial.opensAt));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const defaultClose = (pickupDate: string, s: WeeklySupplier) =>
    `${closeDateFor(pickupDate, s.closeDow ?? new Date(`${pickupDate}T12:00:00Z`).getUTCDay())}T${s.closeTime || "18:00"}`;

  function setPickupDate(pickupDate: string) {
    if (!pickupDate) return setD({ ...d, pickupDate });
    setD({
      ...d,
      pickupDate,
      opensAt: d.opensAt ? `${closeDateFor(pickupDate, openDow)}T${d.opensAt.slice(11) || openTime}` : "",
      suppliers: d.suppliers.map((rs) => {
        const s = weeklySuppliers.find((w) => w.id === rs.supplierId);
        return s ? { ...rs, closesAt: defaultClose(pickupDate, s) } : rs;
      }),
    });
  }

  function toggleSupplier(s: WeeklySupplier, on: boolean) {
    setD({
      ...d,
      suppliers: on
        ? [...d.suppliers, { supplierId: s.id, closesAt: defaultClose(d.pickupDate, s) }]
        : d.suppliers.filter((rs) => rs.supplierId !== s.id),
    });
  }

  async function save() {
    setBusy(true);
    setError("");
    setMsg("");
    const body = { ...d, opensAt: autoOpen ? d.opensAt || `${closeDateFor(d.pickupDate, openDow)}T${openTime}` : "" };
    try {
      if (roundId) {
        await api("PATCH", `/api/admin/rounds/${roundId}`, body);
        setMsg("נשמר");
        router.refresh();
      } else {
        const res = await api<{ id: number }>("POST", "/api/admin/rounds", body);
        router.push(`/woadmin/rounds/${res.id}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    } finally {
      setBusy(false);
    }
  }

  const weekday = d.pickupDate ? WEEKDAYS_HE[new Date(`${d.pickupDate}T12:00:00Z`).getUTCDay()] : "";

  return (
    <fieldset disabled={readOnly || busy} className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className={labelCls}>תאריך איסוף {weekday && `(יום ${weekday})`}</label>
        <input type="date" value={d.pickupDate} onChange={(e) => setPickupDate(e.target.value)} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>שעות איסוף</label>
        <input
          value={d.pickupHours}
          onChange={(e) => setD({ ...d, pickupHours: e.target.value })}
          placeholder="למשל 17:00-20:00"
          className={inputCls}
        />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>ספק/י השבוע ומועד הסגירה</label>
        <div className="space-y-1">
          {weeklySuppliers.map((s) => {
            const rs = d.suppliers.find((x) => x.supplierId === s.id);
            return (
              <div key={s.id} className="flex items-center gap-3 flex-wrap">
                <label className="flex items-center gap-2 w-40">
                  <input type="checkbox" checked={Boolean(rs)} onChange={(e) => toggleSupplier(s, e.target.checked)} />
                  {s.name}
                </label>
                {rs && (
                  <input
                    type="datetime-local"
                    value={rs.closesAt}
                    onChange={(e) =>
                      setD({
                        ...d,
                        suppliers: d.suppliers.map((x) => (x.supplierId === s.id ? { ...x, closesAt: e.target.value } : x)),
                      })
                    }
                    className={`${inputCls} w-auto`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="sm:col-span-2 flex items-center gap-3 flex-wrap">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={autoOpen} onChange={(e) => setAutoOpen(e.target.checked)} />
          פתיחה אוטומטית
        </label>
        {autoOpen && (
          <input
            type="datetime-local"
            value={d.opensAt || `${closeDateFor(d.pickupDate, openDow)}T${openTime}`}
            onChange={(e) => setD({ ...d, opensAt: e.target.value })}
            className={`${inputCls} w-auto`}
          />
        )}
        {!autoOpen && <span className="text-xs text-stone-500">הסבב ייפתח רק בלחיצה על &quot;פתיחה עכשיו&quot;.</span>}
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>קישור לקבוצת הווטסאפ של השבוע</label>
        <input
          dir="ltr"
          value={d.whatsappGroupLink}
          onChange={(e) => setD({ ...d, whatsappGroupLink: e.target.value })}
          className={inputCls}
        />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>הערה לשבוע (מוצגת בחנות: חג, רמדאן, חלוקה במקום חריג...)</label>
        <textarea
          rows={2}
          value={d.weekNote}
          onChange={(e) => setD({ ...d, weekNote: e.target.value })}
          className={inputCls}
        />
      </div>
      {!readOnly && (
        <div className="sm:col-span-2 flex items-center gap-3">
          <button type="button" onClick={save} className={btnPrimary}>
            {roundId ? "שמירה" : "יצירת הסבב"}
          </button>
          {msg && <span className="text-green-700 text-sm">{msg}</span>}
          {error && <span className="text-red-700 text-sm">{error}</span>}
        </div>
      )}
    </fieldset>
  );
}
