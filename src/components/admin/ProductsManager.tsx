"use client";

// Products (spec 4.6): search and filter by category/supplier, availability
// toggle in the table, and a form with source, purchase item and how many
// of this product make one purchase unit (4.11).
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatPrice } from "@/lib/format";
import { api, btnDanger, btnPrimary, btnSecondary, inputCls, labelCls } from "./ui";

export type ProductRow = {
  id: number;
  name_he: string;
  short_name_he: string;
  description: string;
  price: number;
  category_id: number | null;
  supplier_id: number | null;
  source: "weekly_supplier" | "stock";
  purchase_item_id: number | null;
  per_purchase_unit: number;
  image_url: string | null;
  is_available: boolean;
  sort_order: number;
};

type Opt = { id: number; name: string };
type PurchaseOpt = Opt & { supplier_id: number; supplier_price: number; whole_units_only: boolean };

async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/admin/upload", { method: "POST", body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || "העלאת התמונה נכשלה");
  return data.url as string;
}

const EMPTY: Omit<ProductRow, "id"> = {
  name_he: "",
  short_name_he: "",
  description: "",
  price: 0,
  category_id: null,
  supplier_id: null,
  source: "stock",
  purchase_item_id: null,
  per_purchase_unit: 1,
  image_url: null,
  is_available: true,
  sort_order: 0,
};

function ProductForm({
  initial,
  categories,
  suppliers,
  purchaseItems,
  weeklySupplierIds,
  onDone,
}: {
  initial?: ProductRow;
  categories: Opt[];
  suppliers: Opt[];
  purchaseItems: PurchaseOpt[];
  weeklySupplierIds: number[];
  onDone: () => void;
}) {
  const [v, setV] = useState<Omit<ProductRow, "id">>(initial ? { ...initial } : EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const items = purchaseItems.filter((i) => i.supplier_id === v.supplier_id);
  const item = purchaseItems.find((i) => i.id === v.purchase_item_id);

  function setSupplier(id: number | null) {
    setV({
      ...v,
      supplier_id: id,
      // Products of a weekly supplier are usually that week's produce.
      source: id && weeklySupplierIds.includes(id) ? "weekly_supplier" : id ? "stock" : v.source,
      purchase_item_id: purchaseItems.some((i) => i.id === v.purchase_item_id && i.supplier_id === id)
        ? v.purchase_item_id
        : null,
    });
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      let image_url = v.image_url;
      if (file) image_url = await uploadImage(file);
      const body = { ...v, image_url };
      if (initial) await api("PATCH", `/api/admin/products/${initial.id}`, body);
      else await api("POST", "/api/admin/products", body);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!initial || !confirm(`למחוק את "${initial.name_he}"? הזמנות קודמות לא יושפעו.`)) return;
    try {
      await api("DELETE", `/api/admin/products/${initial.id}`);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    }
  }

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 grid gap-2 sm:grid-cols-4">
      <div className="sm:col-span-2">
        <label className={labelCls}>שם</label>
        <input value={v.name_he} onChange={(e) => setV({ ...v, name_he: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>שם קצר (לתוויות)</label>
        <input value={v.short_name_he} onChange={(e) => setV({ ...v, short_name_he: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>מחיר מכירה (₪)</label>
        <input
          type="number"
          step="0.01"
          value={v.price}
          onChange={(e) => setV({ ...v, price: Number(e.target.value) })}
          className={inputCls}
        />
      </div>
      <div>
        <label className={labelCls}>קטגוריה</label>
        <select
          value={v.category_id ?? ""}
          onChange={(e) => setV({ ...v, category_id: e.target.value ? Number(e.target.value) : null })}
          className={inputCls}
        >
          <option value="">—</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls}>ספק</label>
        <select
          value={v.supplier_id ?? ""}
          onChange={(e) => setSupplier(e.target.value ? Number(e.target.value) : null)}
          className={inputCls}
        >
          <option value="">—</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls}>מקור</label>
        <select
          value={v.source}
          onChange={(e) => setV({ ...v, source: e.target.value as ProductRow["source"] })}
          className={inputCls}
        >
          <option value="weekly_supplier">ספק השבוע (רק בשבוע שלו)</option>
          <option value="stock">מלאי (כל שבוע)</option>
        </select>
      </div>
      <div>
        <label className={labelCls}>סדר תצוגה</label>
        <input
          type="number"
          value={v.sort_order}
          onChange={(e) => setV({ ...v, sort_order: Number(e.target.value) })}
          className={inputCls}
        />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>פריט רכש</label>
        <select
          value={v.purchase_item_id ?? ""}
          onChange={(e) => setV({ ...v, purchase_item_id: e.target.value ? Number(e.target.value) : null })}
          className={inputCls}
          disabled={!v.supplier_id}
        >
          <option value="">— נקנה כמו שהוא, במחיר המכירה —</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} ({formatPrice(i.supplier_price)} לספק{i.whole_units_only ? ", יחידות שלמות" : ""})
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>כמה מהמוצר ביחידת רכש אחת</label>
        <input
          type="number"
          step="0.001"
          min="0.001"
          value={v.per_purchase_unit}
          onChange={(e) => setV({ ...v, per_purchase_unit: Number(e.target.value) })}
          className={inputCls}
          disabled={!v.purchase_item_id}
        />
        {item && (
          <div className="text-xs text-stone-500 mt-0.5">
            למשל: סל = 1, חצי סל = 2, ביצה בודדת ממגש 30 = 30. כלומר {v.per_purchase_unit || 1} &quot;{v.name_he || "מוצר"}&quot; = {item.name} אחד.
          </div>
        )}
      </div>
      <div className="sm:col-span-4">
        <label className={labelCls}>תיאור (מוצג בחנות)</label>
        <textarea
          rows={2}
          value={v.description}
          onChange={(e) => setV({ ...v, description: e.target.value })}
          className={inputCls}
        />
      </div>
      <div className="sm:col-span-4 flex items-center gap-3 flex-wrap">
        {(file || v.image_url) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={file ? URL.createObjectURL(file) : v.image_url || ""}
            alt=""
            className="w-14 h-14 object-cover rounded-lg border"
          />
        )}
        <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm" />
        {(file || v.image_url) && (
          <button
            onClick={() => {
              setFile(null);
              setV({ ...v, image_url: null });
            }}
            className="text-xs text-red-600 hover:underline"
          >
            הסרת תמונה
          </button>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={v.is_available} onChange={(e) => setV({ ...v, is_available: e.target.checked })} />
          זמין להזמנה
        </label>
      </div>
      <div className="sm:col-span-4 flex gap-2 items-center">
        <button onClick={save} disabled={busy || !v.name_he.trim()} className={btnPrimary}>
          {busy ? "שומר..." : "שמירה"}
        </button>
        <button onClick={onDone} className={btnSecondary}>
          ביטול
        </button>
        {initial && (
          <button onClick={remove} className={`${btnDanger} mr-auto`}>
            מחיקה
          </button>
        )}
        {error && <span className="text-red-700 text-sm">{error}</span>}
      </div>
    </div>
  );
}

export default function ProductsManager({
  products,
  categories,
  suppliers,
  purchaseItems,
  weeklySupplierIds,
}: {
  products: ProductRow[];
  categories: Opt[];
  suppliers: Opt[];
  purchaseItems: PurchaseOpt[];
  weeklySupplierIds: number[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [sup, setSup] = useState("");
  const catName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const supName = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name])), [suppliers]);
  const itemById = useMemo(() => new Map(purchaseItems.map((i) => [i.id, i])), [purchaseItems]);

  const shown = products.filter(
    (p) =>
      (!q || p.name_he.includes(q) || p.short_name_he.includes(q)) &&
      (!cat || String(p.category_id ?? "") === cat) &&
      (!sup || String(p.supplier_id ?? "") === sup),
  );

  const done = () => {
    setEditing(null);
    router.refresh();
  };
  const formProps = { categories, suppliers, purchaseItems, weeklySupplierIds, onDone: done };

  async function toggle(p: ProductRow) {
    await api("PATCH", `/api/admin/products/${p.id}`, { is_available: !p.is_available });
    router.refresh();
  }

  return (
    <main className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">מוצרים</h1>
        <div className="flex gap-2">
          <a href="/api/admin/products/export" className={btnSecondary}>
            ייצוא ל-CSV
          </a>
          <button onClick={() => setEditing("new")} className={btnPrimary}>
            + מוצר חדש
          </button>
        </div>
      </div>
      <div className="flex gap-2 flex-wrap">
        <input placeholder="חיפוש" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} w-48`} />
        <select value={cat} onChange={(e) => setCat(e.target.value)} className={`${inputCls} w-48`}>
          <option value="">כל הקטגוריות</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select value={sup} onChange={(e) => setSup(e.target.value)} className={`${inputCls} w-48`}>
          <option value="">כל הספקים</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      {editing === "new" && <ProductForm {...formProps} />}
      <table className="w-full bg-white rounded-xl border border-stone-200 text-sm">
        <thead>
          <tr className="text-right text-stone-500 border-b">
            <th className="p-2">מוצר</th>
            <th className="p-2">מחיר</th>
            <th className="p-2">קטגוריה</th>
            <th className="p-2">ספק</th>
            <th className="p-2">מקור</th>
            <th className="p-2">פריט רכש</th>
            <th className="p-2">זמין</th>
            <th className="p-2"></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((p) =>
            editing === p.id ? (
              <tr key={p.id}>
                <td colSpan={8} className="p-2">
                  <ProductForm initial={p} {...formProps} />
                </td>
              </tr>
            ) : (
              <tr key={p.id} className={`border-b last:border-0 ${p.is_available ? "" : "text-stone-400"}`}>
                <td className="p-2">{p.name_he}</td>
                <td className="p-2">{formatPrice(p.price)}</td>
                <td className="p-2">{p.category_id ? catName.get(p.category_id) : ""}</td>
                <td className="p-2">{p.supplier_id ? supName.get(p.supplier_id) : ""}</td>
                <td className="p-2">{p.source === "weekly_supplier" ? "ספק השבוע" : "מלאי"}</td>
                <td className="p-2 text-xs">
                  {p.purchase_item_id
                    ? `${itemById.get(p.purchase_item_id)?.name ?? ""}${p.per_purchase_unit !== 1 ? ` ÷${p.per_purchase_unit}` : ""}`
                    : ""}
                </td>
                <td className="p-2">
                  <input type="checkbox" checked={p.is_available} onChange={() => toggle(p)} />
                </td>
                <td className="p-2">
                  <button onClick={() => setEditing(p.id)} className="text-green-700 hover:underline">
                    עריכה
                  </button>
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
      {!shown.length && <p className="text-stone-500">אין מוצרים.</p>}
    </main>
  );
}
