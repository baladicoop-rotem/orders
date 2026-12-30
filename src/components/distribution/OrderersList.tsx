// Orderers to add to the week's group, first-timers on top (spec 4.8).
import type { Orderer } from "@/lib/distribution";
import CopyButton from "@/components/admin/CopyButton";

export default function OrderersList({ orderers }: { orderers: Orderer[] }) {
  const phones = orderers.map((o) => o.phone).filter(Boolean).join("\n");
  const first = orderers.filter((o) => o.firstTime).length;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <CopyButton text={phones} label="העתקת כל המספרים" />
        <span className="text-sm text-stone-500">
          {orderers.length} מזמינים{first ? `, ${first} מזמינים לראשונה` : ""}
        </span>
      </div>
      <ul className="text-sm columns-1 sm:columns-2">
        {orderers.map((o, i) => (
          <li key={i}>
            {o.name} · <span dir="ltr">{o.phone || "—"}</span>
            {o.firstTime && <span className="text-orange-700 font-medium"> · חדש/ה</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
