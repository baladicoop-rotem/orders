"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Category, Product, Supplier } from "@/lib/types";
import ZoomableImage from "./ZoomableImage";

const input = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm w-full";

async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/admin/upload", { method: "POST", body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || "העלאת התמונה נכשלה");
  return data.url as string;
}

function ProductForm({
  categories,
  suppliers,
  initial,
  initialExcludedFromTelAviv,
  initialExcludedFromRegular,
  onDone,
}: {
  categories: Category[];
  suppliers: Supplier[];
  initial?: Product;
  initialExcludedFromTelAviv?: boolean;
  initialExcludedFromRegular?: boolean;
  onDone: () => void;
}) {
  const [name, setName] = useState(initial?.name_he || "");
  const [nameAr, setNameAr] = useState(initial?.name_ar || "");
  const [shortName, setShortName] = useState(initial?.short_name_he || initial?.name_he || "");
  const [shortNameTouched, setShortNameTouched] = useState(false);
  const [price, setPrice] = useState(String(initial?.price ?? ""));
  const [categoryId, setCategoryId] = useState(String(initial?.category_id || ""));
  const [maxQty, setMaxQty] = useState(String(initial?.max_qty ?? 3));
  const [supplierId, setSupplierId] = useState(String(initial?.supplier_id || ""));
  const [available, setAvailable] = useState(initial?.is_available ?? true);
  const [excludedFromTelAviv, setExcludedFromTelAviv] = useState(initialExcludedFromTelAviv ?? false);
  const [excludedFromRegular, setExcludedFromRegular] = useState(initialExcludedFromRegular ?? false);
  const [hasPackaging, setHasPackaging] = useState(initial?.has_packaging_deduction ?? false);
  const [description, setDescription] = useState(initial?.description || "");
  const [imageUrl, setImageUrl] = useState(initial?.image_url || "");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState(initial?.image_url || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function onPickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] || null;
    setImageFile(file);
    setImagePreview(file ? URL.createObjectURL(file) : imageUrl);
  }

  function removeImage() {
    setImageFile(null);
    setImageUrl("");
    setImagePreview("");
  }

  async function save() {
    if (!name.trim() || price === "") return;
    setBusy(true);
    setError("");

    let finalImageUrl = imageUrl;
    let imageWarning = "";
    if (imageFile) {
      try {
        finalImageUrl = await uploadImage(imageFile);
      } catch (e) {
        // Don't let a failed image upload block saving the rest of the product's fields.
        imageWarning = e instanceof Error ? e.message : "העלאת התמונה נכשלה";
      }
    }

    try {
      const body = {
        name_he: name.trim(),
        name_ar: nameAr.trim(),
        short_name_he: shortName.trim() || name.trim(),
        price: Number(price),
        category_id: categoryId ? Number(categoryId) : null,
        max_qty: Number(maxQty) || 3,
        supplier_id: supplierId ? Number(supplierId) : null,
        is_available: available,
        image_url: finalImageUrl || null,
        description: description.trim(),
        excluded_from_tel_aviv: excludedFromTelAviv,
        excluded_from_regular: excludedFromRegular,
        has_packaging_deduction: hasPackaging,
      };
      const res = await fetch(initial ? `/api/admin/products/${initial.id}` : "/api/admin/products", {
        method: initial ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "שגיאה בשמירה");
      }
      setBusy(false);
      if (imageWarning) {
        setError(`שאר הפרטים נשמרו, אך התמונה לא הועלתה: ${imageWarning}`);
        return;
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה בשמירה");
      setBusy(false);
    }
  }

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <div>
        <label className="text-xs text-stone-500">שם המוצר (עברית)</label>
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!initial && !shortNameTouched) setShortName(e.target.value);
          }}
          className={input}
        />
      </div>
      <div className="sm:col-span-1 lg:col-span-2">
        <label className="text-xs text-stone-500">שם המוצר (ערבית)</label>
        <input value={nameAr} onChange={(e) => setNameAr(e.target.value)} dir="rtl" className={input} />
      </div>
      <div>
        <label className="text-xs text-stone-500">שם מקוצר (למדבקות)</label>
        <input
          value={shortName}
          onChange={(e) => {
            setShortName(e.target.value);
            setShortNameTouched(true);
          }}
          className={input}
        />
      </div>
      <div>
        <label className="text-xs text-stone-500">מחיר (₪)</label>
        <input type="number" min="0" step="0.5" value={price} onChange={(e) => setPrice(e.target.value)} className={input} />
      </div>
      <div>
        <label className="text-xs text-stone-500">קטגוריה</label>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={input}>
          <option value="">ללא</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name_he}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="text-xs text-stone-500">כמות מקסימלית</label>
        <input type="number" min="1" value={maxQty} onChange={(e) => setMaxQty(e.target.value)} className={input} />
      </div>
      <div>
        <label className="text-xs text-stone-500">ספק/משפחה</label>
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={input}>
          <option value="">ללא</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <label className="text-xs text-stone-500">תיאור (אופציונלי)</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          className={input}
        />
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <label className="text-xs text-stone-500">תמונת מוצר</label>
        <div className="flex items-center gap-3">
          {imagePreview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imagePreview} alt="" className="w-16 h-16 object-cover rounded-lg border border-stone-200" />
          )}
          <input type="file" accept="image/*" onChange={onPickImage} className="text-sm" />
          {imagePreview && (
            <button type="button" onClick={removeImage} className="text-xs text-red-600 hover:underline">
              הסרת תמונה
            </button>
          )}
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm mt-4">
        <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} />
        זמין להזמנה
      </label>
      <label className="flex items-center gap-2 text-sm mt-4">
        <input
          type="checkbox"
          checked={excludedFromTelAviv}
          onChange={(e) => setExcludedFromTelAviv(e.target.checked)}
        />
        לא כלול בסבב תל אביב
      </label>
      <label className="flex items-center gap-2 text-sm mt-4">
        <input
          type="checkbox"
          checked={excludedFromRegular}
          onChange={(e) => setExcludedFromRegular(e.target.checked)}
        />
        לא כלול בסבב הרגיל (זמין רק בתל אביב)
      </label>
      <label className="flex items-center gap-2 text-sm mt-4">
        <input type="checkbox" checked={hasPackaging} onChange={(e) => setHasPackaging(e.target.checked)} />
        המוצר כולל אריזה (קיזוז לספק)
      </label>
      <div className="flex gap-2 items-end">
        <button
          onClick={save}
          disabled={busy}
          className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
        >
          {busy ? "שומר..." : "שמירה"}
        </button>
        <button onClick={onDone} className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm">
          ביטול
        </button>
      </div>
      {error && <p className="text-xs text-red-600 sm:col-span-2 lg:col-span-3">{error}</p>}
    </div>
  );
}

function InlinePrice({ product, isAdmin }: { product: Product; isAdmin: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(String(product.price));
  const [busy, setBusy] = useState(false);

  if (!isAdmin) {
    return (
      <span className="whitespace-nowrap font-medium">
        {product.price} <span className="text-stone-500">₪</span>
      </span>
    );
  }

  async function commit() {
    const num = Number(value);
    if (!value || Number.isNaN(num) || num === product.price) {
      setValue(String(product.price));
      return;
    }
    setBusy(true);
    await fetch(`/api/admin/products/${product.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ price: num }),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <span className="flex items-center gap-1 whitespace-nowrap font-medium">
      <input
        type="number"
        min="0"
        step="0.5"
        value={value}
        disabled={busy}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="w-16 border border-stone-300 rounded px-1 py-0.5 text-sm text-left"
      />
      <span className="text-stone-500">₪</span>
    </span>
  );
}

export default function ProductsManager({
  categories,
  suppliers,
  products,
  isAdmin,
  excludedFromTelAvivIds,
  excludedFromRegularIds,
}: {
  categories: Category[];
  suppliers: Supplier[];
  products: Product[];
  isAdmin: boolean;
  excludedFromTelAvivIds: number[];
  excludedFromRegularIds: number[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");

  const search = query.trim();
  const matchedProducts = search
    ? products.filter((p) => p.name_he.includes(search) || p.name_ar.includes(search))
    : products;

  const done = () => {
    setEditing(null);
    setAdding(false);
    router.refresh();
  };

  async function toggleAvailable(p: Product) {
    await fetch(`/api/admin/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_available: !p.is_available }),
    });
    router.refresh();
  }

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h1 className="text-2xl font-bold">מוצרים</h1>
        <div className="flex gap-2 flex-wrap">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש מוצר..."
            className={input + " w-auto min-w-[160px] bg-white"}
          />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className={input + " w-auto bg-white"}>
            <option value="">כל הקטגוריות</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name_he}</option>
            ))}
          </select>
          <a
            href="/api/admin/products/export"
            className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm hover:bg-stone-100"
          >
            ייצוא ל-CSV
          </a>
          {isAdmin && (
            <button
              onClick={() => { setAdding(true); setEditing(null); }}
              className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm"
            >
              + מוצר חדש
            </button>
          )}
        </div>
      </div>

      {isAdmin && adding && (
        <div className="mb-4">
          <ProductForm categories={categories} suppliers={suppliers} onDone={done} />
        </div>
      )}

      {search && !matchedProducts.length && (
        <p className="text-stone-400">לא נמצאו מוצרים התואמים לחיפוש</p>
      )}

      <div className="space-y-6">
        {categories
          .filter((c) => !filter || c.id === Number(filter))
          .map((cat) => {
            const catProducts = matchedProducts.filter((p) => p.category_id === cat.id);
            if (!catProducts.length) return null;
            return (
              <section key={cat.id}>
                <h2 className="font-bold border-b border-stone-300 pb-1 mb-2">{cat.name_he}</h2>
                <ul className="space-y-1">
                  {catProducts.map((p) =>
                    isAdmin && editing === p.id ? (
                      <li key={p.id}>
                        <ProductForm
                          categories={categories}
                          suppliers={suppliers}
                          initial={p}
                          initialExcludedFromTelAviv={excludedFromTelAvivIds.includes(p.id)}
                          initialExcludedFromRegular={excludedFromRegularIds.includes(p.id)}
                          onDone={done}
                        />
                      </li>
                    ) : (
                      <li
                        key={p.id}
                        className={`bg-white border border-stone-200 rounded-lg px-3 py-2 flex items-center gap-3 text-sm ${
                          !p.is_available ? "opacity-50" : ""
                        }`}
                      >
                        {p.image_url ? (
                          <ZoomableImage
                            src={p.image_url}
                            alt=""
                            className="w-10 h-10 object-cover rounded-lg border border-stone-200 shrink-0"
                          />
                        ) : (
                          <span className="w-10 h-10 rounded-lg bg-stone-100 shrink-0" />
                        )}
                        <span className="flex-1">
                          {p.name_he}
                          {excludedFromTelAvivIds.includes(p.id) && (
                            <span className="mr-2 rounded-full px-2 py-0.5 text-xs bg-amber-100 text-amber-800">
                              לא בתל אביב
                            </span>
                          )}
                          {excludedFromRegularIds.includes(p.id) && (
                            <span className="mr-2 rounded-full px-2 py-0.5 text-xs bg-amber-100 text-amber-800">
                              רק בתל אביב
                            </span>
                          )}
                        </span>
                        <InlinePrice product={p} isAdmin={isAdmin} />
                        <span className="text-xs text-stone-400">מקס&apos; {p.max_qty}</span>
                        {isAdmin ? (
                          <button
                            onClick={() => toggleAvailable(p)}
                            className={`rounded-full px-2 py-0.5 text-xs ${
                              p.is_available ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-500"
                            }`}
                          >
                            {p.is_available ? "זמין" : "לא זמין"}
                          </button>
                        ) : (
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs ${
                              p.is_available ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-500"
                            }`}
                          >
                            {p.is_available ? "זמין" : "לא זמין"}
                          </span>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => { setEditing(p.id); setAdding(false); }}
                            className="text-green-700 hover:underline"
                          >
                            עריכה
                          </button>
                        )}
                      </li>
                    )
                  )}
                </ul>
              </section>
            );
          })}
      </div>
    </main>
  );
}
