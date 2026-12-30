import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { dateKey } from "@/lib/types";
import { formatPickupDate } from "@/lib/format";
import OrderEditor from "@/components/admin/OrderEditor";
import { editorCatalog } from "../catalog";

export const dynamic = "force-dynamic";

export default async function NewOrderPage({ searchParams }: { searchParams: { round?: string } }) {
  const roundId = Number(searchParams.round);
  const rounds = await sql`SELECT id, pickup_date, status FROM rounds WHERE id = ${roundId}`;
  const r = rounds[0];
  if (!r) notFound();
  const catalog = await editorCatalog(0);
  return (
    <main className="max-w-4xl space-y-4">
      <Link href={`/woadmin/orders?round=${roundId}`} className="text-sm text-green-700 hover:underline">
        → הזמנות הסבב
      </Link>
      <h1 className="text-2xl font-bold">הזמנה ידנית · {formatPickupDate(dateKey(r.pickup_date))}</h1>
      <p className="text-sm text-stone-500">
        הזמנה טלפונית, הזמנה מאוחרת או מכירת עודף. לקוח חדש מוסיפים קודם ב
        <Link href="/woadmin/customers" className="underline">
          לקוחות
        </Link>
        . מייל אישור אפשר לשלוח מההזמנה אחרי היצירה.
      </p>
      <OrderEditor
        orderId={null}
        roundId={roundId}
        locked={r.status === "locked"}
        initialLines={[]}
        products={catalog.products}
        surplus={catalog.surplus}
        notes=""
        surchargeWaived={false}
        waiveReason=""
        dutyParticipant={null}
        rule={catalog.rule}
      />
    </main>
  );
}
