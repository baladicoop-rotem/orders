"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Category } from "@/lib/types";

const input = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm w-full";

async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/admin/upload", { method: "POST", body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || "העלאת התמונה נכשלה");
  return data.url as string;
}

function CategoryForm({ initial, onDone }: { initial?: Category; onDone: () => void }) {
  const [name, setName] = useState(initial?.name_he || "");
  const [sortOrder, setSortOrder] = useState(String(initial?.sort_order ?? 0));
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
    if (!name.trim()) return;
    setBusy(true);
    setError("");

    let finalImageUrl = imageUrl;
    let imageWarning = "";
    if (imageFile) {
      try {
        finalImageUrl = await uploadImage(imageFile);
      } catch (e) {
        // Don't let a failed image upload block saving the rest of the category's fields.
        imageWarning = e instanceof Error ? e.message : "העלאת התמונה נכשלה";
      }
    }

    const res = await fetch(initial ? `/api/admin/categories/${initial.id}` : "/api/admin/categories", {
      method: initial ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name_he: name.trim(),
        sort_order: Number(sortOrder) || 0,
        description: description.trim(),
        image_url: finalImageUrl || null,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      setError("שגיאה בשמירה");
      return;
    }
    if (imageWarning) {
      setError(`שאר הפרטים נשמרו, אך התמונה לא הועלתה: ${imageWarning}`);
      return;
    }
    onDone();
  }

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 grid gap-2 sm:grid-cols-2">
      <div>
        <label className="text-xs text-stone-500">שם הקטגוריה</label>
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </div>
      <div>
        <label className="text-xs text-stone-500">סדר תצוגה</label>
        <input
          type="number"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          className={input}
        />
      </div>
      <div className="sm:col-span-2">
        <label className="text-xs text-stone-500">תיאור (אופציונלי)</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          className={input}
        />
      </div>
      <div className="sm:col-span-2">
        <label className="text-xs text-stone-500">תמונת קטגוריה (אופציונלי)</label>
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
      <div className="flex gap-2 sm:col-span-2">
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
      {error && <p className="text-xs text-red-600 sm:col-span-2">{error}</p>}
    </div>
  );
}

export default function CategoriesManager({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const done = () => {
    setEditing(null);
    setAdding(false);
    router.refresh();
  };

  async function toggleActive(c: Category) {
    await fetch(`/api/admin/categories/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !c.is_active }),
    });
    router.refresh();
  }

  return (
    <main>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">קטגוריות</h1>
        <button
          onClick={() => { setAdding(true); setEditing(null); }}
          className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm"
        >
          + קטגוריה חדשה
        </button>
      </div>

      {adding && (
        <div className="mb-4">
          <CategoryForm onDone={done} />
        </div>
      )}

      <ul className="space-y-2">
        {categories.map((c) =>
          editing === c.id ? (
            <li key={c.id}>
              <CategoryForm initial={c} onDone={done} />
            </li>
          ) : (
            <li
              key={c.id}
              className={`bg-white border border-stone-200 rounded-lg px-3 py-2 flex items-center gap-3 text-sm ${
                !c.is_active ? "opacity-50" : ""
              }`}
            >
              {c.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.image_url} alt="" className="w-10 h-10 object-cover rounded-lg border border-stone-200 shrink-0" />
              ) : (
                <span className="w-10 h-10 rounded-lg bg-stone-100 shrink-0" />
              )}
              <span className="flex-1">
                <span className="font-medium block">{c.name_he}</span>
                {c.description && <span className="text-xs text-stone-500 block">{c.description}</span>}
              </span>
              <span className="text-xs text-stone-400">סדר {c.sort_order}</span>
              <button
                onClick={() => toggleActive(c)}
                className={`rounded-full px-2 py-0.5 text-xs ${
                  c.is_active ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-500"
                }`}
              >
                {c.is_active ? "פעילה" : "לא פעילה"}
              </button>
              <button
                onClick={() => { setEditing(c.id); setAdding(false); }}
                className="text-green-700 hover:underline"
              >
                עריכה
              </button>
            </li>
          )
        )}
        {!categories.length && <p className="text-stone-400">אין קטגוריות עדיין</p>}
      </ul>
    </main>
  );
}
