"use client";

import { CartItem } from "./types";
import { useEffect, useState, useCallback } from "react";

function cartKey(roundSlug: string): string {
  return roundSlug === "regular" ? "baladi_cart" : `baladi_cart_${roundSlug}`;
}

function cartChangedEvent(roundSlug: string): string {
  return `baladi-cart-changed:${roundSlug}`;
}

export function readCart(roundSlug: string): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(cartKey(roundSlug)) || "[]");
  } catch {
    return [];
  }
}

function writeCart(roundSlug: string, items: CartItem[]) {
  localStorage.setItem(cartKey(roundSlug), JSON.stringify(items));
  window.dispatchEvent(new Event(cartChangedEvent(roundSlug)));
}

export function useCart(roundSlug: string) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setItems(readCart(roundSlug));
    setLoaded(true);
    const onChange = () => setItems(readCart(roundSlug));
    window.addEventListener(cartChangedEvent(roundSlug), onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(cartChangedEvent(roundSlug), onChange);
      window.removeEventListener("storage", onChange);
    };
  }, [roundSlug]);

  const setQty = useCallback((item: Omit<CartItem, "qty">, qty: number) => {
    const cart = readCart(roundSlug);
    const idx = cart.findIndex((c) => c.productId === item.productId);
    if (qty <= 0) {
      if (idx >= 0) cart.splice(idx, 1);
    } else {
      const clamped = Math.min(qty, item.maxQty);
      if (idx >= 0) cart[idx].qty = clamped;
      else cart.push({ ...item, qty: clamped });
    }
    writeCart(roundSlug, cart);
  }, [roundSlug]);

  const clear = useCallback(() => writeCart(roundSlug, []), [roundSlug]);

  const total = items.reduce((s, i) => s + i.price * i.qty, 0);
  const count = items.reduce((s, i) => s + i.qty, 0);

  return { items, setQty, clear, total, count, loaded };
}
