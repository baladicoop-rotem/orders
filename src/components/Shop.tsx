"use client";

import { useState } from "react";
import { Category, Product, RoundType, formatPrice, formatDateHe } from "@/lib/types";
import { useCart } from "@/lib/cart";
import Link from "next/link";
import ZoomableImage from "./ZoomableImage";
import DeliveryStamp from "./DeliveryStamp";

function QtyControl({
  qty,
  maxQty,
  onChange,
}: {
  qty: number;
  maxQty: number;
  onChange: (q: number) => void;
}) {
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
        disabled={qty >= maxQty}
        className="w-8 h-8 rounded-full border border-olive-200 text-lg leading-none hover:bg-olive-50 disabled:opacity-30"
        aria-label="הוספה"
      >
        +
      </button>
    </div>
  );
}

export default function Shop({
  roundType,
  categories,
  products,
  introText,
  deliveryDate,
}: {
  roundType: RoundType;
  categories: Category[];
  products: Product[];
  introText: string;
  deliveryDate: string;
}) {
  const { items, setQty, total, count, loaded } = useCart(roundType.slug);
  const qtyOf = (id: number) => items.find((i) => i.productId === id)?.qty ?? 0;
  const checkoutHref = roundType.slug === "regular" ? "/checkout" : `/${roundType.slug.replace(/_/g, "-")}/checkout`;
  const stampTop = roundType.slug === "regular" ? "יום חמישי" : roundType.name_he;

  const [query, setQuery] = useState("");
  const search = query.trim();
  const matchedProducts = search
    ? products.filter((p) => p.name_he.includes(search) || p.name_ar.includes(search))
    : products;

  return (
    <main className="max-w-3xl mx-auto p-4 pb-28">
      <header className="text-center my-6">
        {deliveryDate && <DeliveryStamp top={stampTop} bottom={formatDateHe(deliveryDate)} />}
        <h1 className="font-display text-3xl font-medium mt-4 mb-3">בלדי בקטמון — הזמנות הקואופ</h1>
        {roundType.slug !== "regular" && (
          <p className="inline-block bg-olive-50 border border-olive-200 text-olive-800 rounded-full px-3 py-1 text-sm mb-2">
            {roundType.name_he}
          </p>
        )}
        {introText && (
          <p className="text-ink-600 leading-relaxed whitespace-pre-line">{introText}</p>
        )}
      </header>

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
            {categories.map((c) => (
              <a
                key={c.id}
                href={`#cat-${c.id}`}
                className="bg-parchment-light border border-olive-600 text-olive-800 rounded-full px-3 py-1 text-sm hover:bg-olive-50"
              >
                {c.name_he}
              </a>
            ))}
          </nav>
        )}
      </div>

      {search && !matchedProducts.length && (
        <p className="text-center text-ink-600 my-8">לא נמצאו מוצרים התואמים לחיפוש</p>
      )}

      {categories.map((cat) => {
        const catProducts = matchedProducts.filter((p) => p.category_id === cat.id);
        if (!catProducts.length) return null;
        return (
          <section key={cat.id} id={`cat-${cat.id}`} className="mb-8 scroll-mt-4">
            <div className="flex items-center gap-3 border-b-2 border-fig-600 pb-1 mb-3">
              {cat.image_url && (
                <ZoomableImage
                  src={cat.image_url}
                  alt={cat.name_he}
                  className="w-10 h-10 object-cover rounded-full border border-olive-200 shrink-0"
                />
              )}
              <h2 className="font-display text-xl font-medium">{cat.name_he}</h2>
            </div>
            {cat.description && (
              <p className="text-ink-600 text-sm leading-relaxed mb-3">{cat.description}</p>
            )}
            <ul className="space-y-2">
              {catProducts.map((p) => (
                <li
                  key={p.id}
                  className="bg-parchment-light rounded-xl border border-olive-200 p-3 flex items-center justify-between gap-3"
                >
                  {p.image_url && (
                    <ZoomableImage
                      src={p.image_url}
                      alt={p.name_he}
                      className="w-14 h-14 object-cover rounded-lg border border-olive-200 shrink-0"
                    />
                  )}
                  <div className="flex-1">
                    <div className="font-medium">{p.name_he}</div>
                    {p.description && (
                      <div className="text-ink-600 text-xs leading-snug">{p.description}</div>
                    )}
                    <div className="text-olive-800 font-semibold">{formatPrice(p.price)}</div>
                  </div>
                  {loaded && (
                    <QtyControl
                      qty={qtyOf(p.id)}
                      maxQty={p.max_qty}
                      onChange={(q) =>
                        setQty(
                          { productId: p.id, name: p.name_he, price: p.price, maxQty: p.max_qty },
                          q
                        )
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {count > 0 && (
        <div className="fixed bottom-0 inset-x-0 bg-parchment-light border-t border-olive-200 shadow-lg p-3">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
            <div>
              <span className="font-bold">{count} פריטים</span>
              <span className="mx-2 text-olive-200">|</span>
              <span className="font-bold text-olive-800">{formatPrice(total)}</span>
            </div>
            <Link
              href={checkoutHref}
              className="bg-olive-700 hover:bg-olive-800 text-parchment-light rounded-lg px-6 py-2.5 font-bold"
            >
              לסיום ההזמנה
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}
