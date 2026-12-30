"use client";

// Suppliers (spec 4.6) with their purchase items (4.11). A weekly supplier
// has a default closing day and hour; the two weekly suppliers alternate.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { WEEKDAYS_HE, formatPrice } from "@/lib/format";
import { api, btnPrimary, btnSecondary, card, inputCls, labelCls } from "./ui";

export type SupplierRow = {
  id: number;
  name: string;
  alt_name: string;
  phone: string;
  notes: string;
  is_weekly: boolean;
  default_close_dow: number | null;
  default_close_time: string;
  sort_order: number;
  is_active: boolean;
};

export type PurchaseItemRow = {
  id: number;
  supplier_id: number;
  name: string;
  supplier_price: number;
  whole_units_only: boolean;
  sort_order: number;
  is_active: boolean;
  product_count: number;
};

const EMPTY: Omit<SupplierRow, "id"> = {
  name: "",
  alt_name: "",
  phone: "",
  notes: "",
  is_weekly: false,
  default_close_dow: 2,
  default_close_time: "18:00",
  sort_order: 0,
  is_active: true,
};

function SupplierForm({ initial, onDone }: { initial?: SupplierRow; onDone: () => void }) {
  const [v, setV] = useState<Omit<SupplierRow, "id">>(initial ? { ...initial } : EMPTY);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError("");
    try {
      const body = {
        ...v,
        default_close_dow: v.is_weekly ? v.default_close_dow : null,
        default_close_time: v.is_weekly ? v.default_close_time : null,
      };
      if (initial) await api("PATCH", `/api/admin/suppliers/${initial.id}`, body);
      else await api("POST", "/api/admin/suppliers", body);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 grid gap-2 sm:grid-cols-3">
      <div>
        <label className={labelCls}>שם</label>
        <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>שם נוסף (למשל חוסאן)</label>
        <input value={v.alt_name} onChange={(e) => setV({ ...v, alt_name: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>טלפון</label>
        <input dir="ltr" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} className={inputCls} />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-3">
        <input type="checkbox" checked={v.is_weekly} onChange={(e) => setV({ ...v, is_weekly: e.target.checked })} />
        ספק שבועי (ספק השבוע, לסירוגין)
      </label>
      {v.is_weekly && (
        <>
          <div>
            <label className={labelCls}>יום סגירה</label>
            <select
              value={v.default_close_dow ?? 2}
              onChange={(e) => setV({ ...v, default_close_dow: Number(e.target.value) })}
              className={inputCls}
            >
              {WEEKDAYS_HE.map((d, i) => (
                <option key={i} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>שעת סגירה</label>
            <input
              type="time"
              value={v.default_close_time || ""}
              onChange={(e) => setV({ ...v, default_close_time: e.target.value })}
              className={inputCls}
            />
          </div>
        </>
      )}
      <div>
        <label className={labelCls}>סדר תצוגה</label>
        <input
          type="number"
          value={v.sort_order}
          onChange={(e) => setV({ ...v, sort_order: Number(e.target.value) })}
          className={inputCls}
        />
      </div>
      <div className="sm:col-span-3">
        <label className={labelCls}>הערות</label>
        <input value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} className={inputCls} />
      </div>
      <div className="sm:col-span-3 flex gap-2 items-center">
        <button onClick={save} disabled={busy || !v.name.trim()} className={btnPrimary}>
          שמירה
        </button>
        <button onClick={onDone} className={btnSecondary}>
          ביטול
        </button>
        {error && <span className="text-red-700 text-sm">{error}</span>}
      </div>
    </div>
  );
}

function PurchaseItems({ supplierId, items }: { supplierId: number; items: PurchaseItemRow[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState({ name: "", supplier_price: "", whole_units_only: true });
  const [error, setError] = useState("");

  async function patch(id: number, body: Record<string, unknown>) {
    setError("");
    try {
      await api("PATCH", `/api/admin/purchase-items/${id}`, body);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    }
  }

  async function add() {
    setError("");
    try {
      await api("POST", "/api/admin/purchase-items", {
        supplier_id: supplierId,
        name: draft.name,
        supplier_price: Number(draft.supplier_price) || 0,
        whole_units_only: draft.whole_units_only,
      });
      setDraft({ name: "", supplier_price: "", whole_units_only: true });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    }
  }

  return (
    <div className="mt-3">
      <div className="text-xs text-stone-500 mb-1">
        פריטי רכש — מה שהקואופ קונה מהספק ובאיזו יחידה (למשל סל, מגש 30 ביצים, ק״ג). המחיר הוא לספק, ליחידת רכש.
      </div>
      <table className="w-full text-sm">
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className={`border-t ${i.is_active ? "" : "opacity-50"}`}>
              <td className="py-1">
                <input
                  defaultValue={i.name}
                  onBlur={(e) => e.target.value !== i.name && patch(i.id, { name: e.target.value })}
                  className={inputCls}
                />
              </td>
              <td className="py-1 w-28">
                <input
                  type="number"
                  step="0.01"
                  defaultValue={i.supplier_price}
                  onBlur={(e) => Number(e.target.value) !== i.supplier_price && patch(i.id, { supplier_price: e.target.value })}
                  className={inputCls}
                  title="מחיר לספק"
                />
              </td>
              <td className="py-1 px-2 whitespace-nowrap">
                <label className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={i.whole_units_only}
                    onChange={(e) => patch(i.id, { whole_units_only: e.target.checked })}
                  />
                  יחידות שלמות
                </label>
              </td>
              <td className="py-1 text-xs text-stone-500 whitespace-nowrap">{i.product_count} מוצרים</td>
              <td className="py-1">
                <button onClick={() => patch(i.id, { is_active: !i.is_active })} className="text-xs text-stone-600 hover:underline">
                  {i.is_active ? "השבתה" : "הפעלה"}
                </button>
              </td>
            </tr>
          ))}
          <tr className="border-t">
            <td className="py-1">
              <input
                placeholder="פריט רכש חדש"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className={inputCls}
              />
            </td>
            <td className="py-1">
              <input
                type="number"
                step="0.01"
                placeholder="מחיר לספק"
                value={draft.supplier_price}
                onChange={(e) => setDraft({ ...draft, supplier_price: e.target.value })}
                className={inputCls}
              />
            </td>
            <td className="py-1 px-2">
              <label className="flex items-center gap-1 text-xs whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={draft.whole_units_only}
                  onChange={(e) => setDraft({ ...draft, whole_units_only: e.target.checked })}
                />
                יחידות שלמות
              </label>
            </td>
            <td colSpan={2} className="py-1">
              <button onClick={add} disabled={!draft.name.trim()} className={btnSecondary}>
                הוספה
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      {error && <p className="text-red-700 text-sm">{error}</p>}
    </div>
  );
}

export default function SuppliersManager({
  suppliers,
  purchaseItems,
}: {
  suppliers: SupplierRow[];
  purchaseItems: PurchaseItemRow[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const done = () => {
    setEditing(null);
    router.refresh();
  };

  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">ספקים ופריטי רכש</h1>
        <button onClick={() => setEditing("new")} className={btnPrimary}>
          + ספק חדש
        </button>
      </div>
      {editing === "new" && <SupplierForm onDone={done} />}
      {suppliers.map((s) =>
        editing === s.id ? (
          <SupplierForm key={s.id} initial={s} onDone={done} />
        ) : (
          <section key={s.id} className={`${card} ${s.is_active ? "" : "opacity-60"}`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <span className="font-bold">{s.name}</span>
                {s.alt_name && <span className="text-stone-500"> ({s.alt_name})</span>}
                {s.is_weekly && (
                  <span className="mr-2 text-xs bg-green-100 text-green-800 rounded-full px-2 py-0.5">
                    ספק שבועי · סגירה ב{WEEKDAYS_HE[s.default_close_dow ?? 0]} {s.default_close_time}
                  </span>
                )}
                {!s.is_active && <span className="mr-2 text-xs text-stone-500">(לא פעיל)</span>}
                {s.phone && (
                  <span className="text-sm text-stone-500 mr-2" dir="ltr">
                    {s.phone}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <button onClick={() => setEditing(s.id)} className={btnSecondary}>
                  עריכה
                </button>
                <button
                  onClick={async () => {
                    await api("PATCH", `/api/admin/suppliers/${s.id}`, { is_active: !s.is_active });
                    router.refresh();
                  }}
                  className={btnSecondary}
                >
                  {s.is_active ? "השבתה" : "הפעלה"}
                </button>
              </div>
            </div>
            {s.notes && <p className="text-sm text-stone-600 mt-1">{s.notes}</p>}
            <PurchaseItems supplierId={s.id} items={purchaseItems.filter((i) => i.supplier_id === s.id)} />
            {purchaseItems.some((i) => i.supplier_id === s.id && i.is_active) && (
              <p className="text-xs text-stone-500 mt-1">
                מחירים לספק:{" "}
                {purchaseItems
                  .filter((i) => i.supplier_id === s.id && i.is_active)
                  .map((i) => `${i.name} ${formatPrice(i.supplier_price)}`)
                  .join(" · ")}
              </p>
            )}
          </section>
        ),
      )}
    </main>
  );
}
