import Link from "next/link";
import DeliveryStamp from "@/components/DeliveryStamp";
import { WHATSAPP_GROUP_LINKS } from "@/lib/whatsapp";

export default function SuccessPage({
  searchParams,
}: {
  searchParams: { order?: string; round?: string; new?: string };
}) {
  const homeHref = searchParams.round && searchParams.round !== "regular" ? `/${searchParams.round.replace(/_/g, "-")}` : "/";
  // First order from this phone number: invite them to the round's WhatsApp group.
  const groupLink =
    searchParams.new === "1" ? WHATSAPP_GROUP_LINKS[searchParams.round || "regular"] : undefined;

  return (
    <main className="max-w-xl mx-auto p-6 mt-16 text-center">
      <div className="bg-parchment-light border border-olive-200 rounded-xl p-8">
        <DeliveryStamp top="✓" bottom="ההזמנה אושרה" />
        <h1 className="font-display text-2xl font-medium mt-4 mb-3">ההזמנה התקבלה!</h1>
        {searchParams.order && (
          <p className="text-lg mb-3">
            מספר הזמנה: <b>{searchParams.order}</b>
          </p>
        )}
        <p className="text-ink-600 leading-relaxed">
          מייל אישור עם פרטי ההזמנה נשלח אליך.
          <br />
          התשלום במזומן בעת קבלת ההזמנה.
        </p>
      </div>
      {groupLink && (
        <div className="bg-parchment-light border-2 border-olive-600 rounded-xl p-6 mt-6">
          <h2 className="font-display text-xl font-medium mb-2">ברוכים הבאים!</h2>
          <p className="text-ink-600 leading-relaxed mb-4">
            נשמח לצרף אותך לקבוצת הווטסאפ שלנו. שם מתפרסמים עדכונים על הסבבים הבאים.
          </p>
          <a
            href={groupLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block bg-olive-700 hover:bg-olive-800 text-parchment-light rounded-lg py-3 px-6 font-bold"
          >
            הצטרפות לקבוצת הווטסאפ
          </a>
        </div>
      )}
      <Link href={homeHref} className="inline-block mt-6 text-olive-700 underline">
        חזרה לדף הראשי
      </Link>
    </main>
  );
}
