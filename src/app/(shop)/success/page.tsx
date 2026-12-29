import Link from "next/link";
import DeliveryStamp from "@/components/DeliveryStamp";
import LastOrderSummary from "@/components/LastOrderSummary";

export default function SuccessPage({ searchParams }: { searchParams: { order?: string } }) {
  const orderNumber = (searchParams.order || "").replace(/\D/g, "");

  return (
    <main className="max-w-xl mx-auto p-6 mt-16 text-center">
      <div className="bg-parchment-light border border-olive-200 rounded-xl p-8">
        <DeliveryStamp top="✓" bottom="ההזמנה התקבלה" />
        <h1 className="font-display text-2xl font-medium mt-4 mb-3">תודה על ההזמנה!</h1>
        {orderNumber && (
          <p className="text-lg mb-3">
            מספר הזמנה: <b>{orderNumber}</b>
          </p>
        )}
        <p className="text-ink-600 leading-relaxed">
          מייל אישור עם פרטי ההזמנה נשלח אליך.
          <br />
          התשלום במזומן, בזמן האיסוף.
        </p>
        <LastOrderSummary orderNumber={orderNumber} />
      </div>
      <p className="mt-6 text-ink-600">
        אפשר לצפות בהזמנה ולערוך אותה עד הסגירה ב
        <Link href="/account" className="text-olive-700 underline">
          חשבון שלי
        </Link>
        .
      </p>
      <Link href="/" className="inline-block mt-3 text-olive-700 underline">
        חזרה לדף הראשי
      </Link>
    </main>
  );
}
