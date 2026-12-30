"use client";

// The duty board (spec 4.5), laid out like the duty sheet: a column per
// week, rows for supplier, transporter, host and notes. Clicking a slot opens
// the editor below: the assignment helper's suggestions, a search for anyone
// else, an optional second person, "not final", a note, and the slot's
// messages (WhatsApp text to send by hand, or email now).
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { BoardSlot, BoardWeek, Candidate, SlotKind } from "@/lib/roster";
import { formatDay, formatPickupDate } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";
import CustomerPicker from "./CustomerPicker";
import { api, btnPrimary, btnSecondary, btnDanger, card, inputCls, labelCls } from "./ui";

const KIND_LABEL: Record<SlotKind, string> = { transport: "מוביל/ה", host: "מארח/ת" };
const ROLE_LABEL: Record<string, string> = {
  transport: "הובלה",
  host: "חלוקה",
  backup_transport: "גיבוי הובלה",
  special_transport: "הובלות מיוחדות",
  one_time_host: "אירוח חד-פעמי",
};
const MESSAGES = [
  { kind: "publish", label: "שיבוץ" },
  { kind: "early", label: "תזכורת" },
  { kind: "confirm", label: "בקשת אישור" },
  { kind: "details", label: "פרטים לפני" },
] as const;

function SlotCell({ slot, onClick, selected }: { slot: BoardSlot | null; onClick: () => void; selected: boolean }) {
  if (!slot) return <td className="p-1.5 border border-stone-200" />;
  return (
    <td className={`p-0 border border-stone-200 ${selected ? "ring-2 ring-teal-600 ring-inset" : ""}`}>
      <button onClick={onClick} className="w-full h-full min-h-[3.25rem] p-1.5 text-right hover:bg-teal-50 align-top">
        {slot.name ? (
          <>
            <span className="font-medium">
              {slot.name}
              {slot.isTentative ? "?" : ""}
            </span>
            {slot.partnerName && <span className="block text-xs text-stone-600">+ {slot.partnerName}</span>}
            <span className="block text-[11px] text-stone-500">
              {slot.confirmedAt ? "✓ אישר/ה" : "טרם אישר/ה"}
              {slot.assignedBy === "self" ? " · נרשם/ה" : ""}
            </span>
          </>
        ) : (
          <span className="text-teal-700 text-sm">+ פנוי</span>
        )}
      </button>
    </td>
  );
}

export default function DutyBoard({ weeks }: { weeks: BoardWeek[] }) {
  const [sel, setSel] = useState<{ week: BoardWeek; slot: BoardSlot } | null>(null);
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto bg-white rounded-xl border border-stone-200">
        <table className="text-sm border-collapse min-w-full">
          <tbody>
            <tr className="bg-stone-50">
              <th className="p-1.5 border border-stone-200 text-right w-20">תאריך</th>
              {weeks.map((w) => (
                <th key={w.roundId} className="p-1.5 border border-stone-200 text-right font-semibold whitespace-nowrap min-w-[8.5rem]">
                  {formatPickupDate(w.pickupDate)}
                </th>
              ))}
            </tr>
            <tr>
              <th className="p-1.5 border border-stone-200 text-right">ספק</th>
              {weeks.map((w) => (
                <td key={w.roundId} className="p-1.5 border border-stone-200">
                  {w.suppliers.map((s) => s.name + (s.altName ? ` (${s.altName})` : "")).join(" / ") || "—"}
                </td>
              ))}
            </tr>
            {(["transport", "host"] as const).map((k) => (
              <tr key={k}>
                <th className="p-1.5 border border-stone-200 text-right">{KIND_LABEL[k]}</th>
                {weeks.map((w) => (
                  <SlotCell
                    key={w.roundId}
                    slot={w.slots[k]}
                    selected={sel?.slot.id === w.slots[k]?.id}
                    onClick={() => w.slots[k] && setSel({ week: w, slot: w.slots[k]! })}
                  />
                ))}
              </tr>
            ))}
            <tr>
              <th className="p-1.5 border border-stone-200 text-right">הערות</th>
              {weeks.map((w) => (
                <td key={w.roundId} className="p-1.5 border border-stone-200 text-xs text-stone-600">
                  {[w.weekNote, w.slots.transport?.note, w.slots.host?.note].filter(Boolean).join(" · ")}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {sel && <SlotEditor key={sel.slot.id} week={sel.week} slot={sel.slot} onClose={() => setSel(null)} />}
    </div>
  );
}

function SlotEditor({ week, slot, onClose }: { week: BoardWeek; slot: BoardSlot; onClose: () => void }) {
  const router = useRouter();
  const [person, setPerson] = useState<{ id: number; name: string } | null>(slot.customerId ? { id: slot.customerId, name: slot.name } : null);
  const [partner, setPartner] = useState<{ id: number; name: string } | null>(
    slot.partnerId ? { id: slot.partnerId, name: slot.partnerName } : null,
  );
  const [tentative, setTentative] = useState(slot.isTentative);
  const [note, setNote] = useState(slot.note);
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [picking, setPicking] = useState<"person" | "partner" | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ candidates: Candidate[] }>("GET", `/api/admin/duty/slots/${slot.id}/candidates`)
      .then((r) => setCands(r.candidates))
      .catch(() => setCands([]));
  }, [slot.id]);

  async function save(clear = false) {
    setBusy(true);
    setMsg("");
    try {
      await api("PUT", `/api/admin/duty/slots/${slot.id}`, {
        customerId: clear ? null : person?.id ?? null,
        partnerCustomerId: clear ? null : partner?.id ?? null,
        isTentative: !clear && tentative,
        note: clear ? "" : note,
      });
      setMsg("נשמר");
      router.refresh();
      if (clear) onClose();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function whatsapp(kind: string) {
    try {
      const r = await api<{ text: string }>("GET", `/api/admin/duty/slots/${slot.id}/message?kind=${kind}`);
      if (slot.phone) window.open(waLink(slot.phone, r.text), "_blank");
      else {
        await navigator.clipboard.writeText(r.text);
        setMsg("אין טלפון — הטקסט הועתק");
      }
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  async function email(kind: string) {
    try {
      await api("POST", `/api/admin/duty/slots/${slot.id}/message`, { kind });
      setMsg("המייל נשלח");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  const saved = slot.customerId && person?.id === slot.customerId;
  return (
    <div className={`${card} space-y-3`}>
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">
          {KIND_LABEL[slot.kind]} · {formatPickupDate(week.pickupDate)} · {week.suppliers.map((s) => s.name).join(" / ")}
        </h3>
        <button className="text-sm text-stone-500 underline" onClick={onClose}>
          סגירה
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div>
            <span className={labelCls}>תורן/ית</span>
            <p className="font-medium">
              {person ? person.name : "— פנוי —"}{" "}
              <button className="text-xs text-teal-700 underline" onClick={() => setPicking(picking === "person" ? null : "person")}>
                חיפוש לקוח/ה
              </button>
            </p>
            {picking === "person" && (
              <CustomerPicker
                onPick={(c) => {
                  setPerson({ id: c.id, name: c.name });
                  setPicking(null);
                }}
              />
            )}
          </div>
          <div>
            <span className={labelCls}>אדם נוסף (שותף/ה או מלווה)</span>
            <p>
              {partner ? partner.name : "—"}{" "}
              <button className="text-xs text-teal-700 underline" onClick={() => setPicking(picking === "partner" ? null : "partner")}>
                בחירה
              </button>
              {partner && (
                <button className="text-xs text-stone-500 underline mr-2" onClick={() => setPartner(null)}>
                  הסרה
                </button>
              )}
            </p>
            {picking === "partner" && (
              <CustomerPicker
                onPick={(c) => {
                  setPartner({ id: c.id, name: c.name });
                  setPicking(null);
                }}
              />
            )}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={tentative} onChange={(e) => setTentative(e.target.checked)} />
            לא סופי (&quot;?&quot;)
          </label>
          <label className="block">
            <span className={labelCls}>הערה</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
          </label>
          <div className="flex gap-2 flex-wrap">
            <button className={btnPrimary} disabled={busy} onClick={() => save()}>
              שמירה
            </button>
            {slot.customerId && (
              <button className={btnDanger} disabled={busy} onClick={() => save(true)}>
                פינוי המשבצת
              </button>
            )}
          </div>
          {msg && <p className="text-sm text-stone-600">{msg}</p>}
          {saved && (
            <div className="pt-2 border-t border-stone-100 space-y-1">
              <span className={labelCls}>הודעות ל{slot.name}</span>
              {MESSAGES.map((m) => (
                <div key={m.kind} className="flex items-center gap-2 text-sm">
                  <span className="w-24">{m.label}</span>
                  <button className="text-teal-700 underline" onClick={() => whatsapp(m.kind)}>
                    ווטסאפ
                  </button>
                  {slot.email && (
                    <button className="text-teal-700 underline" onClick={() => email(m.kind)}>
                      מייל עכשיו
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <span className={labelCls}>הצעות מרשימת התורנים (התאמה, ואז מי שחיכה הכי הרבה)</span>
          {cands === null ? (
            <p className="text-sm text-stone-500">טוען…</p>
          ) : cands.length === 0 ? (
            <p className="text-sm text-stone-500">אין עדיין פרופילי תורנות. מוסיפים אותם בכרטיס הלקוח.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-stone-100 text-sm">
              {cands.map((c) => (
                <li key={c.customerId}>
                  <button
                    className={`w-full text-right p-1.5 hover:bg-teal-50 ${!c.roleMatch || !c.supplierOk ? "opacity-60" : ""}`}
                    onClick={() => setPerson({ id: c.customerId, name: c.name })}
                  >
                    <span className="font-medium">{c.name}</span>
                    <span className="text-xs text-stone-500">
                      {" "}
                      · {c.roles.map((r) => ROLE_LABEL[r] || r).join(", ") || "ללא תפקיד"}
                      {!c.supplierOk && " · לא מוביל/ה מהספק הזה"}
                      {c.rosterStatus === "occasional" && " · לברר מדי פעם"}
                    </span>
                    <span className="block text-xs text-stone-500">
                      בסידור: {c.countInPeriod}
                      {c.desiredFrequency ? ` (רצוי: ${c.desiredFrequency})` : ""} · לאחרונה:{" "}
                      {c.lastAssigned ? formatDay(c.lastAssigned) : "אף פעם"}
                      {c.availability ? ` · ${c.availability}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-stone-500">
            <button className={btnSecondary} onClick={() => setPicking("person")}>
              מישהו/י אחר/ת…
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
