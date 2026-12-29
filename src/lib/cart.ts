"use client";

// The cart lives in localStorage (spec 3.2), so it survives a refresh and
// needs no account. Components stay in sync through a custom window event
// plus the cross-tab "storage" event.
//
// Edit mode: "עריכת ההזמנה" in "החשבון שלי" loads the open round's order into
// the cart and records its number under EDIT_KEY. Checkout then sends
// editing: true, and the server replaces that order instead of refusing a
// second one. Lines whose supplier already closed come in `locked`: shown,
// not changeable (the server keeps them as they are anyway).
import { useCallback, useEffect, useState } from "react";

export type CartItem = {
  /** "p:<productId>" for a catalog product, "s:<surplusItemId>" for surplus. */
  key: string;
  productId: number | null;
  surplusItemId: number | null;
  name: string;
  price: number;
  /** Only surplus has a limit (what's left). null = no limit. */
  maxQty: number | null;
  qty: number;
  locked?: boolean;
};

export type CartEdit = { orderNumber: number; notes: string };

const CART_KEY = "baladi_cart";
const EDIT_KEY = "baladi_cart_edit";
const EVENT = "baladi-cart-changed";

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export function readCart(): CartItem[] {
  const items = read<CartItem[]>(CART_KEY, []);
  // Drops anything in an older cart shape.
  return Array.isArray(items) ? items.filter((i) => typeof i?.key === "string" && i.qty > 0) : [];
}

export function readEdit(): CartEdit | null {
  return read<CartEdit | null>(EDIT_KEY, null);
}

export function writeCart(items: CartItem[], edit?: CartEdit | null) {
  localStorage.setItem(CART_KEY, JSON.stringify(items));
  if (edit !== undefined) {
    if (edit) localStorage.setItem(EDIT_KEY, JSON.stringify(edit));
    else localStorage.removeItem(EDIT_KEY);
  }
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Loads an order into the cart for editing. Items already in the cart that
 * aren't in the order are kept, so "add these to my existing order" works.
 * With `add`, quantities of items in both are summed instead.
 */
export function startEditing(orderItems: CartItem[], edit: CartEdit, opts: { add?: boolean } = {}) {
  const current = readCart();
  const merged = orderItems.map((o) => {
    const c = current.find((x) => x.key === o.key);
    return opts.add && c && !o.locked ? { ...o, qty: o.qty + c.qty } : o;
  });
  const rest = current.filter((c) => !orderItems.some((o) => o.key === c.key));
  writeCart([...merged, ...rest], edit);
}

export function useCart() {
  const [items, setItems] = useState<CartItem[]>([]);
  const [edit, setEdit] = useState<CartEdit | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const sync = () => {
      setItems(readCart());
      setEdit(readEdit());
    };
    sync();
    setLoaded(true);
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setQty = useCallback((item: Omit<CartItem, "qty">, qty: number) => {
    const cart = readCart();
    const idx = cart.findIndex((c) => c.key === item.key);
    if (idx >= 0 && cart[idx].locked) return;
    const clamped = item.maxQty != null ? Math.min(qty, item.maxQty) : qty;
    if (clamped <= 0) {
      if (idx >= 0) cart.splice(idx, 1);
    } else if (idx >= 0) cart[idx] = { ...cart[idx], ...item, qty: clamped };
    else cart.push({ ...item, qty: clamped });
    writeCart(cart);
  }, []);

  /** Empties the cart and leaves edit mode. */
  const clear = useCallback(() => writeCart([], null), []);

  /**
   * Brings the cart in line with the current catalog: drops what can't be
   * ordered any more and refreshes names, prices and limits. Locked lines
   * stay, since they're not in the catalog once their supplier closed.
   */
  const syncWithCatalog = useCallback((catalog: Map<string, Omit<CartItem, "qty">>) => {
    const cart = readCart();
    const next: CartItem[] = [];
    for (const c of cart) {
      if (c.locked) {
        next.push(c);
        continue;
      }
      const cur = catalog.get(c.key);
      if (!cur) continue;
      next.push({ ...c, ...cur, qty: cur.maxQty != null ? Math.min(c.qty, cur.maxQty) : c.qty });
    }
    if (JSON.stringify(next) !== JSON.stringify(cart)) writeCart(next);
  }, []);

  /** Removes items by key (e.g. what the server reported unavailable). */
  const remove = useCallback((keys: string[]) => {
    writeCart(readCart().filter((c) => c.locked || !keys.includes(c.key)));
  }, []);

  const total = Math.round(items.reduce((s, i) => s + i.price * i.qty, 0) * 100) / 100;
  const count = items.reduce((s, i) => s + i.qty, 0);

  return { items, edit, setQty, clear, syncWithCatalog, remove, total, count, loaded };
}
