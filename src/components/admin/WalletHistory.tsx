"use client";

// Wallet history table (spec 4.12). Admins may delete a hand-entered row of
// an unlocked round; cash from customers is edited in the intake instead.
import { useRouter } from "next/navigation";
import { WALLET_ENTRY_LABELS, formatDay, formatPrice } from "@/lib/format";
import type { WalletHistoryRow } from "@/lib/wallet";
import { api } from "./ui";

export default function WalletHistory({ rows, canDelete }: { rows: WalletHistoryRow[]; canDelete: boolean }) {
  const router = useRouter();
  async function remove(id: number) {
    if (!confirm("למחוק את התנועה? תנועה מקושרת בחשבון הלקוח תימחק גם היא.")) return;
    try {
      await api("DELETE", `/api/admin/wallet/${id}`);
      router.refresh();
    } catch (e) {
      alert((e as Error).message);
    }
  }
  if (!rows.length) return <p className="text-sm text-stone-500">אין תנועות.</p>;
  return (
    <div className="overflow-x-auto bg-white rounded-xl border border-stone-200">
      <table className="w-full text-sm">
        <thead className="bg-stone-50 text-stone-500 text-xs">
          <tr>
            <th className="p-2 text-right">תאריך</th>
            <th className="p-2 text-right">סבב</th>
            <th className="p-2 text-right">סוג</th>
            <th className="p-2 text-right">סכום</th>
            <th className="p-2 text-right">ספק / לקוח</th>
            <th className="p-2 text-right">הערה</th>
            {canDelete && <th className="p-2" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-stone-100">
              <td className="p-2 whitespace-nowrap">{formatDay(r.createdAt)}</td>
              <td className="p-2 whitespace-nowrap">{r.pickupDate ? formatDay(r.pickupDate) : "—"}</td>
              <td className="p-2">{WALLET_ENTRY_LABELS[r.type]}</td>
              <td className={`p-2 whitespace-nowrap font-medium ${r.amount < 0 ? "text-red-700" : "text-green-700"}`} dir="ltr">
                {r.amount > 0 ? "+" : ""}
                {formatPrice(r.amount)}
              </td>
              <td className="p-2">{r.party}</td>
              <td className="p-2 text-stone-600">
                {r.note}
                {r.createdBy && <span className="block text-xs text-stone-400">{r.createdBy.replace(/^(admin|duty):/, "")}</span>}
              </td>
              {canDelete && (
                <td className="p-2">
                  {r.id && !r.locked && (
                    <button className="text-xs text-red-700 underline" onClick={() => remove(r.id!)}>
                      מחיקה
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
