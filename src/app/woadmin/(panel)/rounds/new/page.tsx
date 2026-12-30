import { getSetting } from "@/lib/db";
import { getWeeklySuppliers, suggestNextRound } from "@/lib/rounds";
import RoundForm from "@/components/admin/RoundForm";

export const dynamic = "force-dynamic";

export default async function NewRoundPage() {
  const [initial, weekly, openDow, openTime] = await Promise.all([
    suggestNextRound(),
    getWeeklySuppliers(),
    getSetting("open_dow"),
    getSetting("open_time"),
  ]);
  return (
    <main className="max-w-2xl">
      <h1 className="text-2xl font-bold mb-1">סבב חדש</h1>
      <p className="text-sm text-stone-500 mb-4">
        ספק השבוע הוצע לפי הסירוגין (הספק שלא הובילו ממנו בסבב הקודם). אפשר לשנות.
      </p>
      <div className="bg-white rounded-xl border border-stone-200 p-4">
        <RoundForm
          initial={initial}
          weeklySuppliers={weekly}
          openDow={openDow === "" ? 0 : Number(openDow)}
          openTime={openTime || "08:00"}
        />
      </div>
    </main>
  );
}
