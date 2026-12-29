"use client";

// Checkout (spec 3.3). The summary comes from POST /api/orders/quote, so
// prices and the surcharge are the server's, never the cart's. The customer
// is identified by phone, or by their "החשבון שלי" session; only a
// signed-in customer sees their balance here (everyone gets it in the
// confirmation email).
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatPickupDate, formatPrice } from "@/lib/format";
import { startEditing, useCart, type CartItem } from "@/lib/cart";

// Remembers the phone between orders. Saved only after a successful order.
const DETAILS_KEY = "baladi_customer_details";
export const LAST_ORDER_KEY = "baladi_last_order";

type Quote = {
  who: "session" | "known" | "new" | null;
  name?: string;
  hasExistingOrder: boolean;
  existingOrderNumber?: number;
  lines: { key: string; name: string; unitPrice: number; quantity: number; lineTotal: number; frozen: boolean }[];
  unavailable: string[];
  itemsTotal: number;
  surcharge: number;
  total: number;
  balance: { before: number; after: { label: string; amount: number } } | null;
};

const input =
  "w-full border border-olive-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-olive-600 bg-white";
const card = "bg-parchment-light rounded-xl border border-olive-200 p-4";

export default function CheckoutForm({ pickupDate, pickupHours }: { pickupDate: string; pickupHours: string }) {
  const { items, edit, setQty, clear, remove, loaded } = useCart();
  const router = useRouter();

  const [phone, setPhone] = useState("");
  const [phoneForQuote, setPhoneForQuote] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [mailingList, setMailingList] = useState(true);
  const [notes, setNotes] = useState("");
  const [notesTouched, setNotesTouched] = useState(false);

  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [removedNote, setRemovedNote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DETAILS_KEY) || "null");
      if (saved?.phone) {
        setPhone(saved.phone);
        setPhoneForQuote(saved.phone);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (edit && !notesTouched) setNotes(edit.notes || "");
  }, [edit, notesTouched]);

  const payloadItems = useCallback(
    () => items.map((i) => ({ productId: i.productId, surplusItemId: i.surplusItemId, qty: i.qty })),
    [items],
  );

  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/orders/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: payloadItems(), phone: phoneForQuote, editing: Boolean(edit) }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setQuoteError(data.error || "שגיאה בחישוב ההזמנה");
          return;
        }
        setQuoteError("");
        setQuote(data);
        if (data.unavailable?.length) {
          remove(data.unavailable);
          setRemovedNote(true);
        }
      } catch {
        if (!cancelled) setQuoteError("שגיאה בחישוב ההזמנה");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loaded, payloadItems, phoneForQuote, edit, remove]);

  if (!loaded) return null;
  if (!items.length) {
    return (
      <div className="text-center mt-10 space-y-3">
        <p>הסל ריק.</p>
        {edit && <p className="text-sm text-ink-600">כדי לבטל את ההזמנה כולה, אפשר להיכנס לחשבון שלי.</p>}
        <Link href="/" className="text-olive-700 underline">
          חזרה לרשימת המוצרים
        </Link>
      </div>
    );
  }

  const who = quote?.who ?? null;
  const signedIn = who === "session";
  const blockedByExisting = Boolean(quote?.hasExistingOrder && !(signedIn && edit));

  async function addToExistingOrder() {
    setError("");
    const res = await fetch("/api/account/order");
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "שגיאה בטעינת ההזמנה");
      return;
    }
    const orderItems: CartItem[] = data.items.map((i: CartItem) => ({ ...i, maxQty: null }));
    startEditing(orderItems, { orderNumber: data.orderNumber, notes: data.notes }, { add: true });
  }

  async function submit(e?: React.FormEvent, opts: { resend?: boolean } = {}) {
    e?.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: payloadItems(),
          notes,
          phone: signedIn ? "" : phone,
          name,
          email,
          address,
          mailingList,
          editing: Boolean(edit),
          verificationCode: needsCode && !opts.resend ? code : "",
          resendCode: Boolean(opts.resend),
        }),
      });
      const data = await res.json();
      if (res.ok && data.needsVerification) {
        setNeedsCode(true);
        setCode("");
        setSubmitting(false);
        return;
      }
      if (!res.ok) {
        if (data.code === "unavailable" && data.unavailable) remove(data.unavailable);
        throw new Error(data.error || "שגיאה בשליחת ההזמנה");
      }
      try {
        if (!signedIn && phone) localStorage.setItem(DETAILS_KEY, JSON.stringify({ phone }));
        sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(data.summary));
      } catch {}
      clear();
      router.push(`/success?order=${data.orderNumber}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "שגיאה בשליחת ההזמנה");
      setSubmitting(false);
    }
  }

  const canSubmit =
    quote &&
    !blockedByExisting &&
    (signedIn || who === "known" || (who === "new" && name.trim() && email.trim()));

  return (
    <form onSubmit={(e) => submit(e)} className="space-y-6">
      {edit && (
        <p className="bg-olive-50 border-2 border-olive-600 rounded-xl p-3">
          עדכון הזמנה מס&apos; <b>{edit.orderNumber}</b>. ההזמנה תוחלף בפריטים שלמטה.
        </p>
      )}

      <section className={card}>
        <h2 className="font-display font-medium text-lg mb-3">סיכום הזמנה</h2>
        {removedNote && (
          <p className="text-sm bg-wheat-200 rounded-lg p-2 mb-2">מוצרים שכבר אינם זמינים הוסרו מהסל.</p>
        )}
        <ul className="divide-y divide-olive-50">
          {(quote?.lines ?? []).map((l) => {
            const item = items.find((i) => i.key === l.key);
            return (
              <li key={l.key} className="py-2 flex items-center justify-between gap-2">
                <span className="flex-1">
                  {l.name}
                  {l.frozen && <span className="text-xs text-ink-600"> (נסגר אצל הספק)</span>}
                </span>
                <span className="text-sm text-ink-600">
                  {l.quantity} × {formatPrice(l.unitPrice)}
                </span>
                <span className="w-16 text-left">{formatPrice(l.lineTotal)}</span>
                {item && !l.frozen ? (
                  <button
                    type="button"
                    onClick={() => setQty(item, 0)}
                    className="text-fig-600 text-sm hover:underline"
                  >
                    הסרה
                  </button>
                ) : (
                  <span className="w-9" />
                )}
              </li>
            );
          })}
        </ul>
        {quote && (
          <div className="border-t border-olive-200 mt-2 pt-2 space-y-1">
            {quote.surcharge > 0 && (
              <>
                <div className="flex justify-between text-sm">
                  <span>סכום מוצרים</span>
                  <span>{formatPrice(quote.itemsTotal)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span>תוספת — לא משתתף/ת בתורנות</span>
                  <span>{formatPrice(quote.surcharge)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between font-bold">
              <span>סכום ההזמנה</span>
              <span className="text-olive-800">{formatPrice(quote.total)}</span>
            </div>
            {quote.balance ? (
              <>
                <div className="flex justify-between text-sm text-ink-600">
                  <span>יתרה קודמת</span>
                  <span>
                    {quote.balance.before > 0
                      ? `זכות ${formatPrice(quote.balance.before)}`
                      : quote.balance.before < 0
                        ? `חוב ${formatPrice(-quote.balance.before)}`
                        : formatPrice(0)}
                  </span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>{quote.balance.after.label}</span>
                  <span className="text-olive-800">{formatPrice(quote.balance.after.amount)}</span>
                </div>
              </>
            ) : (
              <p className="text-xs text-ink-600">
                היתרה הקודמת והסכום לתשלום יופיעו במייל האישור.{" "}
                <Link href="/account" className="underline">
                  כניסה לחשבון שלי
                </Link>{" "}
                מציגה אותם כבר עכשיו.
              </p>
            )}
            <p className="text-sm text-ink-600">התשלום במזומן, בזמן האיסוף.</p>
          </div>
        )}
        {quoteError && <p className="text-fig-700 text-sm mt-2">{quoteError}</p>}
        <Link href="/" className="inline-block mt-3 text-olive-700 text-sm underline">
          חזרה לחנות לשינוי הסל
        </Link>
      </section>

      <section className={card}>
        <h2 className="font-display font-medium text-lg mb-1">איסוף</h2>
        <p>
          איסוף ב{formatPickupDate(pickupDate)}
          {pickupHours ? ` (${pickupHours})` : ""}. פרטי ההגעה יפורסמו בקבוצת הווטסאפ של השבוע.
        </p>
      </section>

      <section className={`${card} space-y-3`}>
        <h2 className="font-display font-medium text-lg">מי מזמין/ה?</h2>
        {signedIn ? (
          <p>
            מזמינים בתור <b>{quote?.name}</b>.
          </p>
        ) : (
          <>
            <div>
              <label className="block text-sm mb-1">טלפון נייד *</label>
              <div className="flex gap-2">
                <input
                  required
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setNeedsCode(false);
                    if (phoneForQuote) setPhoneForQuote("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !phoneForQuote) {
                      e.preventDefault();
                      setPhoneForQuote(phone);
                    }
                  }}
                  className={input}
                />
                {!phoneForQuote && (
                  <button
                    type="button"
                    onClick={() => setPhoneForQuote(phone)}
                    disabled={phone.replace(/\D/g, "").length < 9}
                    className="bg-olive-700 text-parchment-light rounded-lg px-4 disabled:opacity-40"
                  >
                    המשך
                  </button>
                )}
              </div>
            </div>
            {phoneForQuote && who === "known" && (
              <p className="text-olive-800">✓ מצאנו אותך. מייל האישור יישלח לכתובת הרשומה אצלנו.</p>
            )}
            {phoneForQuote && who === "new" && (
              <div className="space-y-3">
                <p className="text-sm text-ink-600">
                  לא מצאנו את המספר הזה. נשמח להכיר! אם כבר הזמנת בעבר ממספר אחר, אפשר{" "}
                  <Link href="/account" className="underline">
                    להיכנס לחשבון שלי
                  </Link>
                  .
                </p>
                <div>
                  <label className="block text-sm mb-1">שם (אפשר שם משק הבית) *</label>
                  <input required value={name} onChange={(e) => setName(e.target.value)} className={input} />
                </div>
                <div>
                  <label className="block text-sm mb-1">אימייל *</label>
                  <input
                    required
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setNeedsCode(false);
                    }}
                    className={input}
                  />
                </div>
                <div>
                  <label className="block text-sm mb-1">כתובת (לא חובה)</label>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} className={input} />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={mailingList} onChange={(e) => setMailingList(e.target.checked)} />
                  הוסיפו אותי לרשימת התפוצה
                </label>
              </div>
            )}
          </>
        )}
        {quote?.hasExistingOrder && !edit && (
          <div className="bg-wheat-200 border border-wheat-600 rounded-lg p-3 space-y-2">
            {signedIn ? (
              <>
                <p>כבר יש לך הזמנה בסבב הזה (מס&apos; {quote.existingOrderNumber}).</p>
                <button
                  type="button"
                  onClick={addToExistingOrder}
                  className="bg-olive-700 text-parchment-light rounded-lg px-4 py-2"
                >
                  הוספת הפריטים להזמנה הקיימת
                </button>
              </>
            ) : (
              <p>
                כבר קיימת הזמנה בסבב הזה על המספר הזה. כדי לשנות אותה, יש{" "}
                <Link href="/account" className="underline font-bold">
                  להיכנס לחשבון שלי
                </Link>
                .
              </p>
            )}
          </div>
        )}
      </section>

      <section className={card}>
        <label className="block font-display font-medium text-lg mb-2">הערות (לא חובה)</label>
        <textarea
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            setNotesTouched(true);
          }}
          rows={3}
          placeholder="למשל: איזה סוג חמוצים"
          className={input}
        />
      </section>

      {needsCode && (
        <section className="bg-parchment-light rounded-xl border-2 border-olive-600 p-4 space-y-3">
          <h2 className="font-display font-medium text-lg">אימות כתובת המייל</h2>
          <p className="text-sm text-ink-600">
            שלחנו קוד בן 6 ספרות לכתובת <span dir="ltr">{email}</span>. יש להזין אותו כדי להשלים את ההזמנה.
          </p>
          <input
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            dir="ltr"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className={`${input} text-center text-2xl tracking-[0.5em]`}
            placeholder="______"
          />
          <button
            type="button"
            disabled={submitting}
            onClick={() => submit(undefined, { resend: true })}
            className="text-olive-700 text-sm underline disabled:opacity-50"
          >
            לא הגיע? שליחת קוד חדש
          </button>
        </section>
      )}

      {error && <p className="bg-fig-100 border border-fig-400 text-fig-700 rounded-lg p-3">{error}</p>}

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={submitting || !canSubmit}
          className="flex-1 bg-olive-700 hover:bg-olive-800 text-parchment-light rounded-lg py-3 font-bold text-lg disabled:opacity-50"
        >
          {submitting ? "שולח..." : needsCode ? "אישור הקוד ושליחת ההזמנה" : edit ? "עדכון ההזמנה" : "שליחת ההזמנה"}
        </button>
        <Link href="/" className="border border-olive-200 rounded-lg py-3 px-5 hover:bg-olive-50 flex items-center">
          חזרה
        </Link>
      </div>
    </form>
  );
}
