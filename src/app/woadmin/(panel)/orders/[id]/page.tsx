import { sql } from "@/lib/db";
import { OrderItem, PickupPoint, Product, Supplier, formatDateHe } from "@/lib/types";
import { getOrderWithPickup, buildReminderWhatsAppText } from "@/lib/emails";
import { waLink } from "@/lib/whatsapp";
import { getSessionRole } from "@/lib/auth";
import OrderActions from "@/components/OrderActions";
import OrderItemsEditor from "@/components/OrderItemsEditor";
import OrderDestinationEditor from "@/components/OrderDestinationEditor";
import OrderNotesEditor from "@/components/OrderNotesEditor";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const role = await getSessionRole();
  const order = await getOrderWithPickup(id);
  if (!order) notFound();
  const items = (await sql`SELECT * FROM order_items WHERE order_id = ${id} ORDER BY id`) as OrderItem[];
  const products = (await sql`SELECT * FROM products ORDER BY sort_order, id`).map((p) => ({
    ...p,
    price: Number(p.price),
  })) as Product[];
  const pickupPoints = (await sql`
    SELECT * FROM pickup_points
    WHERE round_type_id = ${order.round_type_id} AND is_active = TRUE ORDER BY id`) as PickupPoint[];
  const suppliers = (await sql`SELECT * FROM suppliers WHERE is_active = TRUE ORDER BY sort_order, id`) as Supplier[];
  const roundTypeRows = await sql`SELECT allow_home_delivery FROM round_types WHERE id = ${order.round_type_id}`;
  const allowHomeDelivery = Boolean(roundTypeRows[0]?.allow_home_delivery);

  const whatsappReminderLink = order.phone
    ? waLink(order.phone, await buildReminderWhatsAppText(order))
    : "";

  return (
    <main className="max-w-3xl">
      <Link href="/woadmin" className="text-sm text-green-700 hover:underline no-print">
        → חזרה לרשימת ההזמנות
      </Link>
      <div className="flex items-center justify-between flex-wrap gap-2 my-4">
        <h1 className="text-2xl font-bold">הזמנה מס&apos; {order.order_number}</h1>
        <span className="text-stone-500 text-sm">
          נוצרה: {formatDateHe(order.created_at)} · חלוקה: {formatDateHe(order.delivery_date)}
        </span>
      </div>

      <div className="grid sm:grid-cols-2 gap-4 mb-4">
        <section className="bg-white rounded-xl border border-stone-200 p-4">
          <h2 className="font-bold mb-2">פרטי לקוח/ה</h2>
          <p>{order.customer_name}</p>
          <p dir="ltr" className="text-left sm:text-right">{order.phone}</p>
          <p dir="ltr" className="text-left sm:text-right">{order.email}</p>
        </section>
        <section className="bg-white rounded-xl border border-stone-200 p-4">
          <h2 className="font-bold mb-2">יעד</h2>
          {order.is_home_delivery ? (
            <p>משלוח עד הבית: {order.delivery_address}</p>
          ) : (
            <p>
              {order.pickup_name}
              <br />
              <span className="text-sm text-stone-500">
                אצל {order.pickup_contact}, {order.pickup_address}
              </span>
            </p>
          )}
          <OrderDestinationEditor
            orderId={id}
            isHomeDelivery={order.is_home_delivery}
            deliveryAddress={order.delivery_address}
            pickupPointId={order.pickup_point_id}
            pickupPoints={pickupPoints}
            allowHomeDelivery={allowHomeDelivery}
            isAdmin={!!role?.isAdmin}
          />
        </section>
      </div>

      <OrderNotesEditor orderId={id} notes={order.notes} isAdmin={!!role?.isAdmin} />

      <OrderItemsEditor
        orderId={id}
        items={items}
        products={products}
        suppliers={suppliers}
        totalAmount={Number(order.total_amount)}
        isAdmin={!!role?.isAdmin}
      />

      <OrderActions
        orderId={id}
        confirmationSentAt={order.confirmation_sent_at}
        reminderSentAt={order.reminder_sent_at}
        hasEmail={Boolean(order.email)}
        whatsappReminderLink={whatsappReminderLink}
        isAdmin={!!role?.isAdmin}
      />
    </main>
  );
}
