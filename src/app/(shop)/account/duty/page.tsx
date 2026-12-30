// "התורנויות שלי" (spec 3.5, 4.5): my upcoming slots (release until
// duty_release_days before, confirm), and the published board with free
// slots, open to every active customer.
import Link from "next/link";
import { getAccountCustomerId } from "@/lib/account";
import { getCustomer } from "@/lib/shop";
import { mySlots, openBoard, releaseDays, SLOT_LABELS, type SlotKind } from "@/lib/roster";
import { formatPickupDate } from "@/lib/format";
import DutyActionButton from "@/components/DutyActionButton";

export const dynamic = "force-dynamic";

const ROLE: Record<SlotKind, string> = { transport: "הובלה", host: "אירוח וחלוקה" };

export default async function MyDutyPage() {
  const customerId = getAccountCustomerId();
  const customer = customerId ? await getCustomer(customerId) : null;
  if (!customer) {
    return (
      <main className="max-w-md mx-auto p-6 mt-12 text-center space-y-3">
        <p>כדי לראות את התורנויות ולהירשם, יש להיכנס ל&quot;החשבון שלי&quot;.</p>
        <Link href="/account" className="text-basil-700 underline">כניסה</Link>
      </main>
    );
  }
  const [mine, boards, days] = await Promise.all([mySlots(customer.id), openBoard(), releaseDays()]);
  return (
    <main className="max-w-3xl mx-auto p-4 space-y-5">
      <div className="flex justify-between items-center">
        <h1 className="font-display text-2xl font-bold text-basil-900">התורנויות שלי</h1>
        <Link href="/account" className="text-sm text-basil-700 underline">החשבון שלי</Link>
      </div>

      <section className="bg-paper-light rounded-xl border border-basil-200 p-4">
        {mine.length ? (
          <ul className="space-y-3">
            {mine.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <b>{ROLE[s.kind]}</b> ב{formatPickupDate(s.pickupDate)}
                  {s.suppliers ? ` · ${s.suppliers}` : ""}
                  {s.partnerName ? ` · ${s.isPartner ? "עם" : "יחד עם"} ${s.partnerName}` : ""}
                  {s.isTentative ? " · לא סופי" : ""}
                  <span className="block text-xs text-ink-600">{s.confirmedAt ? "✓ אישרת" : "עוד לא אישרת"}</span>
                </span>
                <span className="flex gap-2 items-center">
                  {!s.confirmedAt && <DutyActionButton action="confirm" slotId={s.id} label="אישור" />}
                  {s.isPartner ? null : s.canRelease ? (
                    <DutyActionButton action="release" slotId={s.id} label="שחרור" ask="לשחרר את המשבצת? היא תחזור להיות פנויה." />
                  ) : (
                    <span className="text-xs text-ink-600">פחות מ-{days} יום לפני — להחלפה יש לפנות למנהלים</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-600">אין לך תורנויות קרובות.</p>
        )}
      </section>

      {boards.length === 0 ? (
        <p className="text-ink-600">אין כרגע סידור פתוח להרשמה.</p>
      ) : (
        boards.map(({ period, weeks }) => (
          <section key={period.id} className="space-y-2">
            <h2 className="font-display text-xl font-bold">{period.name}</h2>
            <ul className="space-y-2">
              {weeks.map((w) => (
                <li key={w.roundId} className="bg-paper-light rounded-xl border border-basil-200 p-3">
                  <div className="font-medium">
                    {formatPickupDate(w.pickupDate)}
                    <span className="text-sm text-ink-600 font-normal">
                      {w.suppliers.length ? ` · ${w.suppliers.map((s) => s.name + (s.altName ? ` (${s.altName})` : "")).join(" / ")}` : ""}
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2 mt-1 text-sm">
                    {(["transport", "host"] as const).map((k) => {
                      const s = w.slots[k];
                      if (!s) return null;
                      return (
                        <div key={k} className="flex items-center justify-between gap-2">
                          <span>
                            {SLOT_LABELS[k]}:{" "}
                            {s.name ? (
                              <>
                                {s.name}
                                {s.partnerName ? ` + ${s.partnerName}` : ""}
                              </>
                            ) : (
                              <span className="text-basil-700">פנוי</span>
                            )}
                          </span>
                          {!s.customerId && <DutyActionButton action="signup" slotId={s.id} label="הרשמה" />}
                        </div>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
