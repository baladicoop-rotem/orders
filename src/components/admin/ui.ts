"use client";

// Shared bits for admin client components: stock Tailwind look (the admin
// panel deliberately doesn't use the storefront's tokens) and a fetch
// wrapper that turns a failed request into a thrown Error with the server's
// Hebrew message.

export const inputCls = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm w-full bg-white";
export const labelCls = "text-xs text-stone-500";
export const btnPrimary =
  "bg-green-700 hover:bg-green-800 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50";
export const btnSecondary = "border border-stone-300 rounded-lg px-4 py-1.5 text-sm hover:bg-stone-50 bg-white disabled:opacity-50";
export const btnDanger = "border border-red-300 text-red-700 rounded-lg px-4 py-1.5 text-sm hover:bg-red-50 disabled:opacity-50";
export const card = "bg-white rounded-xl border border-stone-200 p-4";

export async function api<T = Record<string, unknown>>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `שגיאה (${res.status})`);
  return data as T;
}
