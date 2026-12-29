"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PickupPoint, RoundType, formatPrice } from "@/lib/types";
import { useCart } from "@/lib/cart";

// Remembers the customer's contact details between orders (shared across
// round types — it's the same person). Saved only after a successful order.
const CUSTOMER_DETAILS_KEY = "baladi_customer_details";

export default function CheckoutForm({
  roundType,
  pickupPoints,
}: {
  roundType: RoundType;
  pickupPoints: PickupPoint[];
}) {
  const { items, setQty, total, clear, loaded } = useCart(roundType.slug);
  const router = useRouter();
  const homeHref = roundType.slug === "regular" ? "/" : `/${roundType.slug.replace(/_/g, "-")}`;
  const onlyOnePickupPoint = pickupPoints.length === 1 && !roundType.allow_home_delivery;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [destination, setDestination] = useState<string>(
    onlyOnePickupPoint ? String(pickupPoints[0].id) : ""
  );
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  // New customers only: set when the server emailed a code, so the form
  // shows the code field and the next submit sends the code with the order.
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState("");
  const [codeInfo, setCodeInfo] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOMER_DETAILS_KEY) || "null");
      if (saved) {
        setName((v) => v || saved.name || "");
        setPhone((v) => v || saved.phone || "");
        setEmail((v) => v || saved.email || "");
      }
    } catch {}
  }, []);

  if (!loaded) return null;
  if (!items.length) {
    return (
      <div className="text-center mt-10">
        <p className="mb-4">הסל ריק.</p>
        <Link href={homeHref} className="text-olive-700 underline">חזרה לרשימת המוצרים</Link>
      </div>
    );
  }

  const isDelivery = destination === "delivery";

  function resetVerification() {
    setNeedsCode(false);
    setCode("");
    setCodeInfo("");
  }

  async function submit(e?: React.FormEvent, opts: { resend?: boolean } = {}) {
    e?.preventDefault();
    setError("");
    if (!destination) {
      setError("יש לבחור נקודת איסוף או משלוח עד הבית");
      return;
    }
    if (isDelivery && !deliveryAddress.trim()) {
      setError("יש למלא כתובת למשלוח");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roundTypeId: roundType.id,
          customerName: name,
          phone,
          email,
          pickupPointId: isDelivery ? null : Number(destination),
          isHomeDelivery: isDelivery,
          deliveryAddress: isDelivery ? deliveryAddress : "",
          notes,
          items: items.map((i) => ({ productId: i.productId, qty: i.qty })),
          verificationCode: needsCode && !opts.resend ? code : "",
          resendCode: Boolean(opts.resend),
        }),
      });
      const data = await res.json();
      if (res.ok && data.needsVerification) {
        setNeedsCode(true);
        setCode("");
        setCodeInfo(`שלחנו קוד אימות בן 6 ספרות לכתובת ${email}. יש להזין אותו כדי להשלים את ההזמנה.`);
        setSubmitting(false);
        return;
      }
      if (!res.ok) throw new Error(data.error || "שגיאה בשליחת ההזמנה");
      try {
        localStorage.setItem(CUSTOMER_DETAILS_KEY, JSON.stringify({ name, phone, email }));
      } catch {}
      clear();
      router.push(
        `/success?order=${data.orderNumber}&round=${roundType.slug}${data.isNewCustomer ? "&new=1" : ""}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "שגיאה בשליחת ההזמנה");
      setSubmitting(false);
    }
  }

  const input =
    "w-full border border-olive-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-olive-600";

  return (
    <form onSubmit={(e) => submit(e)} className="space-y-6">
      <section className="bg-parchment-light rounded-xl border border-olive-200 p-4">
        <h2 className="font-display font-medium text-lg mb-3">סיכום הזמנה</h2>
        <ul className="divide-y divide-olive-50">
          {items.map((i) => (
            <li key={i.productId} className="py-2 flex items-center justify-between gap-2">
              <span className="flex-1">{i.name}</span>
              <span className="text-sm text-ink-600">
                {i.qty} × {formatPrice(i.price)}
              </span>
              <button
                type="button"
                onClick={() => setQty({ productId: i.productId, name: i.name, price: i.price, maxQty: i.maxQty }, 0)}
                className="text-fig-600 text-sm hover:underline"
              >
                הסרה
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t border-olive-200 mt-2 pt-2 font-bold flex justify-between">
          <span>סה&quot;כ לתשלום (במזומן בעת המסירה)</span>
          <span className="text-olive-800">{formatPrice(total)}</span>
        </div>
      </section>

      <section className="bg-parchment-light rounded-xl border border-olive-200 p-4 space-y-3">
        <h2 className="font-display font-medium text-lg">פרטים אישיים</h2>
        <div>
          <label className="block text-sm mb-1">שם מלא *</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} className={input} />
        </div>
        <div>
          <label className="block text-sm mb-1">טלפון נייד *</label>
          <input
            required
            type="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              resetVerification();
            }}
            className={input}
            pattern="0[0-9\-\s]{8,12}"
            title="מספר טלפון ישראלי"
          />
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
              resetVerification();
            }}
            className={input}
          />
        </div>
      </section>

      {!onlyOnePickupPoint && (
      <section className="bg-parchment-light rounded-xl border border-olive-200 p-4 space-y-2">
        <h2 className="font-display font-medium text-lg mb-2">נקודת איסוף / משלוח *</h2>
        {pickupPoints.map((p) => (
          <label
            key={p.id}
            className="flex items-start gap-2 p-2 rounded-lg hover:bg-olive-50 cursor-pointer"
          >
            <input
              type="radio"
              name="destination"
              value={p.id}
              checked={destination === String(p.id)}
              onChange={(e) => setDestination(e.target.value)}
              className="mt-1"
            />
            <span>
              <span className="font-medium">{p.neighborhood}</span>
              <span className="block text-sm text-ink-600">
                אצל {p.contact_name}, {p.address} · {p.pickup_hours}
              </span>
            </span>
          </label>
        ))}
        {roundType.allow_home_delivery && (
          <label className="flex items-start gap-2 p-2 rounded-lg hover:bg-olive-50 cursor-pointer">
            <input
              type="radio"
              name="destination"
              value="delivery"
              checked={isDelivery}
              onChange={(e) => setDestination(e.target.value)}
              className="mt-1"
            />
            <span>
              <span className="font-medium">משלוח עד הבית</span>
              <span className="block text-sm text-ink-600">בתיאום — בערב יום החלוקה</span>
            </span>
          </label>
        )}
        {isDelivery && (
          <div className="pr-6">
            <label className="block text-sm mb-1">כתובת מלאה למשלוח *</label>
            <input
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              className={input}
            />
          </div>
        )}
      </section>
      )}

      <section className="bg-parchment-light rounded-xl border border-olive-200 p-4">
        <label className="block font-display font-medium text-lg mb-2">הערות (לא חובה)</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={input} />
      </section>

      {needsCode && (
        <section className="bg-parchment-light rounded-xl border-2 border-olive-600 p-4 space-y-3">
          <h2 className="font-display font-medium text-lg">אימות כתובת אימייל</h2>
          <p className="text-sm text-ink-600">{codeInfo}</p>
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
            לא קיבלת? שליחת קוד חדש
          </button>
        </section>
      )}

      {error && (
        <p className="bg-fig-100 border border-fig-400 text-fig-700 rounded-lg p-3">{error}</p>
      )}

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 bg-olive-700 hover:bg-olive-800 text-parchment-light rounded-lg py-3 font-bold text-lg disabled:opacity-50"
        >
          {submitting ? "שולח..." : needsCode ? "אישור קוד ושליחת הזמנה" : "שליחת הזמנה"}
        </button>
        <Link
          href={homeHref}
          className="border border-olive-200 rounded-lg py-3 px-5 hover:bg-olive-50 flex items-center"
        >
          חזרה
        </Link>
      </div>
    </form>
  );
}
