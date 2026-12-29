"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { OpenRound, ShopCategory, ShopProduct, ShopSurplus } from "@/lib/shop";
import { formatCloseTime, formatPickupDate, formatPrice } from "@/lib/format";
import { useCart, type CartItem } from "@/lib/cart";
import ZoomableImage from "./ZoomableImage";
import DeliveryStamp from "./DeliveryStamp";

type Sellable = Omit<CartItem, "qty"> & { description: string; imageUrl: string | null; note?: string };

function QtyControl({ qty, maxQty, onChange }: { qty: number; maxQty: number | null; onChange: (q: number) => void }) {
  if (qty === 0) {
    return (
      <button
        onClick={() => onChange(1)}
        className="bg-olive-700 hover:bg-olive-800 text-parchment-light rounded-lg px-4 py-1.5 text-sm font-medium"
      >
        הוספה
      </button>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => onChange(qty - 1)}
        className="w-8 h-8 rounded-full border border-olive-200 text-lg leading-none hover:bg-olive-50"
        aria-label="הפחתה"
      >
        −
      </button>
      <span className="w-6 text-center font-semibold">{qty}</span>
      <button
        onClick={() => onChange(qty + 1)}
        disabled={maxQty != null && qty >= maxQty}
        className="w-8 h-8 rounded-full border border-olive-200 text-lg leading-none hover:bg-olive-50 disabled:opacity-30"
        aria-label="הוספה"
      >
        +
      </button>
    </div>
  );
}

function ItemRow({ item, qty, onChange }: { item: Sellable; qty: number; onChange: (q: number) => void }) {
  return (
    <li className="bg-parchment-light rounded-xl border border-olive-200 p-3 flex items-center justify-between gap-3">
      {item.imageUrl && (
        <ZoomableImage
          src={item.imageUrl}
          alt={item.name}
          className="w-14 h-14 object-cover rounded-lg border border-olive-200 shrink-0"
        />
      )}
      <div className="flex-1">
        <div className="font-medium">{item.name}</div>
        {item.description && <div className="text-ink-600 text-xs leading-snug">{item.description}</div>}
        {item.note && <div className="text-ink-600 text-xs leading-snug">{item.note}</div>}
        <div className="text-olive-800 font-semibold">
          {formatPrice(item.price)}
          {item.maxQty != null && <span className="text-xs font-normal text-ink-600"> · נשארו {item.maxQty}</span>}
        </div>
      </div>
      <QtyControl qty={qty} maxQty={item.maxQty} onChange={onChange} />
    </li>
  );
}

export default function Shop({
  round,
  categories,
  products,
  surplus,
}: {
  round: OpenRound;
  categories: ShopCategory[];
  products: ShopProduct[];
  surplus: ShopSurplus[];
}) {
  const { items, edit, setQty, clear, syncWithCatalog, total, count, loaded } = useCart();
  const [query, setQuery] = useState("");

  const productItems: Sellable[] = useMemo(
    () =>
      products.map((p) => ({
        key: `p:${p.id}`,
        productId: p.id,
        surplusItemId: null,
        name: p.name,
        price: p.price,
        maxQty: null,
        description: p.description,
        imageUrl: p.imageUrl,
      })),
    [products],
  );
  const surplusItems: Sellable[] = useMemo(
    () =>
      surplus.map((s) => ({
        key: `s:${s.id}`,
        productId: s.productId,
        surplusItemId: s.id,
        name: s.name,
        price: s.price,
        maxQty: s.remaining,
        description: s.description,
        imageUrl: s.imageUrl,
        note: s.note,
      })),
    [surplus],
  );

  // Drop cart items that can't be ordered this week, refresh prices.
  useEffect(() => {
    if (!loaded) return;
    const catalog = new Map<string, Omit<CartItem, "qty">>();
    for (const it of [...productItems, ...surplusItems]) {
      const { key, productId, surplusItemId, name, price, maxQty } = it;
      catalog.set(key, { key, productId, surplusItemId, name, price, maxQty });
    }
    syncWithCatalog(catalog);
  }, [loaded, productItems, surplusItems, syncWithCatalog]);

  const qtyOf = (key: string) => items.find((i) => i.key === key)?.qty ?? 0;
  const change = (it: Sellable) => (q: number) => {
    const { key, productId, surplusItemId, name, price, maxQty } = it;
    setQty({ key, productId, surplusItemId, name, price, maxQty }, q);
  };

  const search = query.trim();
  const matches = (it: Sellable) => !search || it.name.includes(search) || it.description.includes(search);
  const shownProducts = productItems.filter(matches);
  const shownSurplus = surplusItems.filter(matches);
  const byId = new Map(products.map((p) => [p.id, p]));
  const lockedItems = items.filter((i) => i.locked);

  const supplierNames = round.suppliers.map((s) => s.name).join(" ו");
  const openSuppliers = round.suppliers.filter((s) => !s.isClosed);

  return (
    <main className="max-w-3xl mx-auto p-4 pb-28">
      <div className="flex justify-end">
        <Link href="/account" className="text-olive-700 text-sm underline">
          החשבון שלי
        </Link>
      </div>
      <header className="text-center my-4">
        <DeliveryStamp top="איסוף" bottom={formatPickupDate(round.pickupDate)} />
        <h1 className="font-display text-3xl font-medium mt-4 mb-3">בלדי בקטמון — הזמנות הקואופ</h1>
        <p className="text-ink-600 leading-relaxed">
          {supplierNames && (
            <>
              ספק השבוע: <b>{supplierNames}</b>
              <br />
            </>
          )}
          {openSuppliers.map((s) => (
            <span key={s.id} className="block">
              {round.suppliers.length > 1 ? `${s.name}: ` : ""}ההזמנות נסגרות ב{formatCloseTime(s.closesAt)}
            </span>
          ))}
          איסוף ב{formatPickupDate(round.pickupDate)}
          {round.pickupHours ? ` (${round.pickupHours})` : ""}
        </p>
        {round.weekNote && (
          <p className="mt-3 inline-block bg-wheat-200 border border-wheat-600 rounded-lg px-4 py-2 whitespace-pre-line">
            {round.weekNote}
          </p>
        )}
      </header>

      {edit && (
        <div className="bg-olive-50 border-2 border-olive-600 rounded-xl p-3 mb-4 flex flex-wrap items-center justify-between gap-2">
          <span>
            עריכת הזמנה מס&apos; <b>{edit.orderNumber}</b>. השינויים נשמרים רק אחרי &quot;עדכון ההזמנה&quot;.
          </span>
          <button onClick={clear} className="text-fig-600 text-sm underline">
            ביטול העריכה
          </button>
        </div>
      )}

      <div className="sticky top-0 z-10 -mx-4 px-4 pt-2 pb-2 mb-8 bg-parchment/95 backdrop-blur-sm border-b border-olive-100">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="חיפוש מוצר..."
          className="w-full border border-olive-200 rounded-full px-4 py-2.5 bg-parchment-light"
        />
        {!search && (
          <nav className="flex flex-wrap gap-2 justify-center mt-2">
            {surplusItems.length > 0 && (
              <a
                href="#surplus"
                className="bg-wheat-200 border border-wheat-600 rounded-full px-3 py-1 text-sm hover:bg-wheat-400"
              >
                עודפים
              </a>
            )}
            {categories
              .filter((c) => products.some((p) => p.categoryId === c.id))
              .map((c) => (
                <a
                  key={c.id}
                  href={`#cat-${c.id}`}
                  className="bg-parchment-light border border-olive-600 text-olive-800 rounded-full px-3 py-1 text-sm hover:bg-olive-50"
                >
                  {c.name}
                </a>
              ))}
          </nav>
        )}
      </div>

      {search && !shownProducts.length && !shownSurplus.length && (
        <p className="text-center text-ink-600 my-8">לא נמצאו מוצרים התואמים לחיפוש</p>
      )}

      {loaded && lockedItems.length > 0 && (
        <section className="mb-8">
          <h2 className="font-display text-xl font-medium border-b-2 border-fig-600 pb-1 mb-3">
            פריטים שכבר נסגרו אצל הספק
          </h2>
          <ul className="space-y-1 text-sm text-ink-600">
            {lockedItems.map((i) => (
              <li key={i.key}>
                {i.name} × {i.qty} · {formatPrice(i.price * i.qty)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {shownSurplus.length > 0 && (
        <section id="surplus" className="mb-8 scroll-mt-4">
          <div className="border-b-2 border-wheat-600 pb-1 mb-3">
            <h2 className="font-display text-xl font-medium">עודפים — כמות מוגבלת</h2>
          </div>
          <ul className="space-y-2">
            {shownSurplus.map((it) => (
              <ItemRow key={it.key} item={it} qty={loaded ? qtyOf(it.key) : 0} onChange={change(it)} />
            ))}
          </ul>
        </section>
      )}

      {[...categories, { id: -1, name: "שונות", description: "", imageUrl: null }].map((cat) => {
        const catItems = shownProducts.filter((it) => {
          const categoryId = byId.get(it.productId as number)?.categoryId ?? null;
          return cat.id === -1 ? categoryId == null || !categories.some((c) => c.id === categoryId) : categoryId === cat.id;
        });
        if (!catItems.length) return null;
        return (
          <section key={cat.id} id={`cat-${cat.id}`} className="mb-8 scroll-mt-4">
            <div className="flex items-center gap-3 border-b-2 border-fig-600 pb-1 mb-3">
              {cat.imageUrl && (
                <ZoomableImage
                  src={cat.imageUrl}
                  alt={cat.name}
                  className="w-10 h-10 object-cover rounded-full border border-olive-200 shrink-0"
                />
              )}
              <h2 className="font-display text-xl font-medium">{cat.name}</h2>
            </div>
            {cat.description && <p className="text-ink-600 text-sm leading-relaxed mb-3">{cat.description}</p>}
            <ul className="space-y-2">
              {catItems.map((it) => (
                <ItemRow key={it.key} item={it} qty={loaded ? qtyOf(it.key) : 0} onChange={change(it)} />
              ))}
            </ul>
          </section>
        );
      })}

      {loaded && count > 0 && (
        <div className="fixed bottom-0 inset-x-0 bg-parchment-light border-t border-olive-200 shadow-lg p-3">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
            <div>
              <span className="font-bold">{count} פריטים</span>
              <span className="mx-2 text-olive-200">|</span>
              <span className="font-bold text-olive-800">{formatPrice(total)}</span>
            </div>
            <Link
              href="/checkout"
              className="bg-olive-700 hover:bg-olive-800 text-parchment-light rounded-lg px-6 py-2.5 font-bold"
            >
              {edit ? "לעדכון ההזמנה" : "לסיום ההזמנה"}
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}
