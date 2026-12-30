"use client";

// The customer's duty profile ("רשימת התורנים"): roles, which weekly
// suppliers they'll transport from, availability, desired frequency and
// roster status. Feeds the assignment helper on the duty board.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, btnPrimary, card, inputCls, labelCls } from "./ui";

export type DutyProfile = {
  roles: string[];
  supplierIds: number[];
  availabilityNotes: string;
  desiredFrequency: string;
  rosterStatus: string;
  distributionAddress: string;
};

const ROLES = [
  ["transport", "הובלה"],
  ["host", "חלוקה / אירוח"],
  ["backup_transport", "גיבוי הובלה"],
  ["special_transport", "הובלות מיוחדות"],
  ["one_time_host", "אירוח חד-פעמי"],
] as const;

export default function DutyProfileForm({
  customerId,
  initial,
  weeklySuppliers,
}: {
  customerId: number;
  initial: DutyProfile | null;
  weeklySuppliers: { id: number; name: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(initial));
  const [p, setP] = useState<DutyProfile>(
    initial ?? { roles: [], supplierIds: [], availabilityNotes: "", desiredFrequency: "", rosterStatus: "active", distributionAddress: "" },
  );
  const [msg, setMsg] = useState("");
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  if (!open) {
    return (
      <button className="text-sm text-teal-700 underline" onClick={() => setOpen(true)}>
        + הוספה לרשימת התורנים
      </button>
    );
  }
  return (
    <div className={`${card} space-y-2`}>
      <h3 className="font-semibold">פרופיל תורנות</h3>
      <div className="flex flex-wrap gap-3 text-sm">
        {ROLES.map(([k, label]) => (
          <label key={k} className="flex items-center gap-1">
            <input type="checkbox" checked={p.roles.includes(k)} onChange={() => setP({ ...p, roles: toggle(p.roles, k) })} />
            {label}
          </label>
        ))}
      </div>
      {weeklySuppliers.length > 0 && (
        <div className="text-sm">
          <span className={labelCls}>מוביל/ה מ (ריק = מכל הספקים)</span>
          <div className="flex gap-3">
            {weeklySuppliers.map((s) => (
              <label key={s.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={p.supplierIds.includes(s.id)}
                  onChange={() => setP({ ...p, supplierIds: toggle(p.supplierIds, s.id) })}
                />
                {s.name}
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className={labelCls}>זמינות והערות</span>
          <input value={p.availabilityNotes} onChange={(e) => setP({ ...p, availabilityNotes: e.target.value })} className={inputCls} />
        </label>
        <label className="space-y-1">
          <span className={labelCls}>תדירות רצויה</span>
          <input
            placeholder="למשל: אחת לשבועיים"
            value={p.desiredFrequency}
            onChange={(e) => setP({ ...p, desiredFrequency: e.target.value })}
            className={inputCls}
          />
        </label>
        <label className="space-y-1">
          <span className={labelCls}>סטטוס בסידור</span>
          <select value={p.rosterStatus} onChange={(e) => setP({ ...p, rosterStatus: e.target.value })} className={inputCls}>
            <option value="active">פעיל/ה</option>
            <option value="occasional">לברר מדי פעם</option>
            <option value="out">יצא/ה מהסידור</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className={labelCls}>כתובת חלוקה (אם שונה מהכתובת)</span>
          <input value={p.distributionAddress} onChange={(e) => setP({ ...p, distributionAddress: e.target.value })} className={inputCls} />
        </label>
      </div>
      <div className="flex gap-3 items-center">
        <button
          className={btnPrimary}
          onClick={async () => {
            try {
              await api("PUT", `/api/admin/customers/${customerId}/duty-profile`, p);
              setMsg("נשמר");
              router.refresh();
            } catch (e) {
              setMsg((e as Error).message);
            }
          }}
        >
          שמירה
        </button>
        {initial && (
          <button
            className="text-sm text-stone-500 underline"
            onClick={async () => {
              if (!confirm("להסיר מרשימת התורנים?")) return;
              await api("PUT", `/api/admin/customers/${customerId}/duty-profile`, { remove: true });
              setOpen(false);
              router.refresh();
            }}
          >
            הסרה מהרשימה
          </button>
        )}
        {msg && <span className="text-sm text-stone-600">{msg}</span>}
      </div>
    </div>
  );
}
