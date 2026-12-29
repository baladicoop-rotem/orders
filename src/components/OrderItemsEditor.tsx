"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { OrderItem, Product, Supplier, formatPrice } from "@/lib/types";

const input = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm";

export default function OrderItemsEditor({
  orderId,
  items,
  products,
  suppliers,
  totalAmount,
  isAdmin,
}: {
  orderId: number;
  items: OrderItem[];
  products: Product[];
  suppliers: Supplier[];
  totalAmount: number;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newProductId, setNewProductId] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [showProductSuggestions, setShowProductSuggestions] = useState(false);
  const [newQty, setNewQty] = useState("1");
  const [splitId, setSplitId] = useState<number | null>(null);
  const [splitQty, setSplitQty] = useState("1");
  const [splitSupplierId, setSplitSupplierId] = useState("");
  const [adjustId, setAdjustId] = useState<number | null>(null);
  const [adjustAmount, setAdjustAmount] = useState("");

  async function updateQty(itemId: number, quantity: number) {
    if (quantity < 1) return;
    setBusy(true);
    setError("");
    await fetch(`/api/admin/orders/${orderId}/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity }),
    });
    setBusy(false);
    router.refresh();
  }

  async function removeItem(itemId: number) {
    if (!confirm("להסיר את הפריט מההזמנה?")) return;
    setBusy(true);
    setError("");
    await fetch(`/api/admin/orders/${orderId}/items/${itemId}`, { method: "DELETE" });
    setBusy(false);
    router.refresh();
  }

  function toggleAdjust(item: OrderItem) {
    if (adjustId === item.id) {
      setAdjustId(null);
      return;
    }
    setAdjustId(item.id);
    setSplitId(null);
    setAdjustAmount("");
    setError("");
  }

  async function adjustPrice(item: OrderItem) {
    const priceAdjustment = Number(adjustAmount);
    if (!priceAdjustment) return;
    setBusy(true);
    setError("");
    const res = await fetch(`/api/admin/orders/${orderId}/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceAdjustment }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "עדכון המחיר נכשל");
      return;
    }
    setAdjustId(null);
    router.refresh();
  }

  function toggleSplit(item: OrderItem) {
    setAdjustId(null);
    if (splitId === item.id) {
      setSplitId(null);
      return;
    }
    setSplitId(item.id);
    setSplitQty(String(item.quantity));
    setSplitSupplierId("");
    setError("");
  }

  async function splitItem(item: OrderItem) {
    const quantity = Number(splitQty) || 0;
    if (!splitSupplierId || quantity < 1) return;
    setBusy(true);
    setError("");
    const res = await fetch(`/api/admin/orders/${orderId}/items/${item.id}/split`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity, supplierId: Number(splitSupplierId) }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "ההעברה נכשלה");
      return;
    }
    setSplitId(null);
    router.refresh();
  }

  // Sorted alphabetically for the add-product combobox, same "sort in JS for
  // correct Hebrew collation" convention used elsewhere in this codebase —
  // the incoming prop order is sort_order, not name order.
  const sortedProducts = [...products].sort((a, b) => a.name_he.localeCompare(b.name_he, "he"));
  const productQueryTrimmed = productQuery.trim();
  const productSuggestions = productQueryTrimmed
    ? sortedProducts.filter(
        (p) => p.name_he.includes(productQueryTrimmed) || p.name_ar.includes(productQueryTrimmed)
      )
    : sortedProducts;

  function pickProduct(p: Product) {
    setNewProductId(String(p.id));
    setProductQuery(`${p.name_he} (${formatPrice(p.price)})`);
    setShowProductSuggestions(false);
  }

  async function addItem() {
    if (!newProductId) return;
    setBusy(true);
    setError("");
    const res = await fetch(`/api/admin/orders/${orderId}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: Number(newProductId), quantity: Number(newQty) || 1 }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "הוספת הפריט נכשלה");
      return;
    }
    setNewProductId("");
    setProductQuery("");
    setNewQty("1");
    router.refresh();
  }

  return (
    <section className="bg-white rounded-xl border border-stone-200 p-4 mb-4">
      <h2 className="font-bold mb-2">פריטים</h2>
      <table className="w-full text-sm">
        <thead className="text-right text-stone-500">
          <tr>
            <th className="py-1">מוצר</th>
            <th className="py-1">ספק</th>
            <th className="py-1 w-24">כמות</th>
            <th className="py-1">מחיר יח&apos;</th>
            <th className="py-1">סה&quot;כ</th>
            <th className="py-1 no-print"></th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <Fragment key={i.id}>
              <tr className="border-t border-stone-100">
                <td className="py-2">{i.product_name_he}</td>
                <td className="py-2 text-stone-500">{i.supplier || "—"}</td>
                <td className="py-2">
                  {isAdmin ? (
                    <>
                      <input
                        type="number"
                        min="1"
                        value={i.quantity}
                        disabled={busy}
                        onChange={(e) => updateQty(i.id, Number(e.target.value) || 1)}
                        className={input + " w-16 no-print"}
                      />
                      <span className="hidden print:inline">{i.quantity}</span>
                    </>
                  ) : (
                    i.quantity
                  )}
                </td>
                <td className="py-2">{formatPrice(Number(i.unit_price))}</td>
                <td className="py-2">{formatPrice(Number(i.unit_price) * i.quantity)}</td>
                <td className="py-2 no-print whitespace-nowrap">
                  {isAdmin && (
                    <>
                      <button
                        onClick={() => toggleAdjust(i)}
                        disabled={busy}
                        className="text-green-700 hover:underline text-xs ml-3"
                      >
                        שינוי מחיר
                      </button>
                      <button
                        onClick={() => toggleSplit(i)}
                        disabled={busy}
                        className="text-green-700 hover:underline text-xs ml-3"
                      >
                        העברה לספק אחר
                      </button>
                      <button
                        onClick={() => removeItem(i.id)}
                        disabled={busy}
                        className="text-red-600 hover:underline text-xs"
                      >
                        הסרה
                      </button>
                    </>
                  )}
                </td>
              </tr>
              {adjustId === i.id && (
                <tr className="no-print">
                  <td colSpan={6} className="pb-3">
                    <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 flex flex-wrap items-end gap-2">
                      <div>
                        <label className="text-xs text-stone-500 block">
                          הוספה/הפחתה למחיר יח&apos; (מספר שלילי להפחתה)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          value={adjustAmount}
                          onChange={(e) => setAdjustAmount(e.target.value)}
                          className={input + " w-28"}
                          autoFocus
                        />
                      </div>
                      {Number(adjustAmount) !== 0 && (
                        <span className="text-xs text-stone-600 pb-2">
                          מחיר יח&apos; חדש: {formatPrice(Math.max(0, Number(i.unit_price) + Number(adjustAmount)))}
                          {" · "}סה&quot;כ שורה:{" "}
                          {formatPrice(Math.max(0, Number(i.unit_price) + Number(adjustAmount)) * i.quantity)}
                        </span>
                      )}
                      <button
                        onClick={() => adjustPrice(i)}
                        disabled={busy || !Number(adjustAmount)}
                        className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
                      >
                        עדכון
                      </button>
                      <button onClick={() => setAdjustId(null)} className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm">
                        ביטול
                      </button>
                    </div>
                    <p className="text-xs text-stone-500 mt-1">
                      השינוי מעדכן גם את סה&quot;כ ההזמנה וגם את הסכום לתשלום לספק.
                    </p>
                  </td>
                </tr>
              )}
              {splitId === i.id && (
                <tr key={`${i.id}-split`} className="no-print">
                  <td colSpan={6} className="pb-3">
                    <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 flex flex-wrap items-end gap-2">
                      <div>
                        <label className="text-xs text-stone-500">כמות להעברה (מתוך {i.quantity})</label>
                        <input
                          type="number"
                          min="1"
                          max={i.quantity}
                          value={splitQty}
                          onChange={(e) => setSplitQty(e.target.value)}
                          className={input + " w-24"}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-stone-500">ספק יעד</label>
                        <select
                          value={splitSupplierId}
                          onChange={(e) => setSplitSupplierId(e.target.value)}
                          className={input + " bg-white"}
                        >
                          <option value="">בחירת ספק...</option>
                          {suppliers
                            .filter((s) => s.id !== i.supplier_id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                      </div>
                      <button
                        onClick={() => splitItem(i)}
                        disabled={busy || !splitSupplierId}
                        className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
                      >
                        העברה
                      </button>
                      <button onClick={() => setSplitId(null)} className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm">
                        ביטול
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-stone-300 font-bold">
            <td className="py-2" colSpan={4}>סה&quot;כ לתשלום</td>
            <td className="py-2 text-green-800" colSpan={2}>{formatPrice(totalAmount)}</td>
          </tr>
        </tfoot>
      </table>

      {isAdmin && (
        <div className="flex gap-2 items-end flex-wrap mt-3 pt-3 border-t border-stone-100 no-print">
          <div className="flex-1 min-w-[180px] relative">
            <label className="text-xs text-stone-500">הוספת מוצר</label>
            <input
              type="text"
              value={productQuery}
              onChange={(e) => {
                setProductQuery(e.target.value);
                setNewProductId("");
                setShowProductSuggestions(true);
              }}
              onFocus={() => setShowProductSuggestions(true)}
              onBlur={() => setTimeout(() => setShowProductSuggestions(false), 150)}
              placeholder="הקלדה לחיפוש מוצר..."
              className={input + " w-full bg-white"}
            />
            {showProductSuggestions && productSuggestions.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-stone-300 rounded-lg shadow-lg">
                {productSuggestions.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pickProduct(p)}
                      className="w-full text-right px-2 py-1.5 text-sm hover:bg-stone-100"
                    >
                      {p.name_he} ({formatPrice(p.price)})
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <label className="text-xs text-stone-500">כמות</label>
            <input
              type="number"
              min="1"
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className={input + " w-20"}
            />
          </div>
          <button
            onClick={addItem}
            disabled={busy || !newProductId}
            className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
          >
            הוספה
          </button>
        </div>
      )}
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </section>
  );
}
