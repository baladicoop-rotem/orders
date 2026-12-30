import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { dateKey } from "@/lib/types";
import { ROUND_STATUS_LABELS, TRANSACTION_LABELS, formatDay, formatPickupDate, formatPrice } from "@/lib/format";
import OrderEditor from "@/components/admin/OrderEditor";
import { editorCatalog } from "../catalog";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const rows = await sql`
    SELECT o.*, r.pickup_date, r.status AS round_status, c.name AS current_name, c.status AS customer_status
    FROM orders o JOIN rounds r ON r.id = o.round_id JOIN customers c ON c.id = o.customer_id
    WHERE o.id = ${id}`;
  const o = rows[0];
  if (!o) notFound();
  const [items, tx, catalog] = await Promise.all([
    sql`SELECT * FROM order_items WHERE order_id = ${id} ORDER BY id`,
    sql`SELECT type, amount, note, created_by, updated_at FROM customer_transactions WHERE order_id = ${id} ORDER BY id`,
    editorCatalog(id),
  ]);
  const locked = o.round_status === "locked";

  return (
    <main className="max-w-4xl space-y-4">
      <Link href={`/woadmin/orders?round=${o.round_id}`} className="text-sm text-green-700 hover:underline">
        → הזמנות הסבב
      </Link>
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">הזמנה מס&apos; {o.order_number}</h1>
        <span className="text-sm text-stone-500">
          סבב{" "}
          <Link href={`/woadmin/rounds/${o.round_id}`} className="underline">
            {formatPickupDate(dateKey(o.pickup_date))}
          </Link>{" "}
          · {ROUND_STATUS_LABELS[o.round_status as string]}
        </span>
      </div>
      <section className="bg-white rounded-xl border border-stone-200 p-4 text-sm grid sm:grid-cols-3 gap-2">
        <div>
          <Link href={`/woadmin/customers/${o.customer_id}`} className="font-bold text-green-700 hover:underline">
            {o.current_name}
          </Link>
          {o.customer_status === "pending" && <span className="text-xs text-amber-700"> (חדש, ממתין לאישור)</span>}
        </div>
        <div dir="ltr" className="text-right">
          {o.phone}
        </div>
        <div dir="ltr" className="text-right">
          {o.email}
        </div>
        <div className="text-stone-500 sm:col-span-3">
          נוצרה {formatDay(o.created_at instanceof Date ? o.created_at.toISOString() : String(o.created_at))} · נערכה לאחרונה ע״י{" "}
          {o.last_edited_by === "admin" ? "מנהל" : "הלקוח"}
          {o.duty_participant ? " · משתתף/ת בתורנות (בזמן ההזמנה)" : ""}
          {o.surcharge_waived ? ` · ויתור על התוספת: ${o.surcharge_waive_reason}` : ""}
        </div>
      </section>
      {locked && <p className="text-sm text-amber-800">הסבב נעול: אי אפשר לשנות את ההזמנה. תיקון נעשה בתנועה ידנית בכרטיס הלקוח.</p>}

      <OrderEditor
        orderId={id}
        roundId={o.round_id as number}
        locked={locked}
        initialLines={items.map((i) => ({
          id: i.id as number,
          productId: (i.product_id as number) ?? null,
          surplusItemId: (i.surplus_item_id as number) ?? null,
          name: `${i.product_name_he}${i.surplus_item_id ? " (עודף)" : ""}`,
          unitPrice: Number(i.unit_price),
          quantity: i.quantity as number,
          suppliedQuantity: (i.supplied_quantity as number) ?? null,
        }))}
        products={catalog.products}
        surplus={catalog.surplus}
        notes={o.notes as string}
        surchargeWaived={Boolean(o.surcharge_waived)}
        waiveReason={o.surcharge_waive_reason as string}
        dutyParticipant={Boolean(o.duty_participant)}
        rule={catalog.rule}
      />

      <section className="bg-white rounded-xl border border-stone-200 p-4">
        <h2 className="font-bold mb-2">תנועות בחשבון שקשורות להזמנה</h2>
        <ul className="text-sm space-y-0.5">
          {tx.map((t, i) => (
            <li key={i}>
              {TRANSACTION_LABELS[t.type as string]}: {formatPrice(Number(t.amount))}
              {t.note ? ` · ${t.note}` : ""} <span className="text-stone-400">({t.created_by as string})</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
