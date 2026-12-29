import { sql } from "@/lib/db";
import { OrderItem, Product, Supplier, formatDateHe } from "@/lib/types";
import { getSessionRole } from "@/lib/auth";
import OrderActions from "@/components/OrderActions";
import OrderItemsEditor from "@/components/OrderItemsEditor";
import OrderNotesEditor from "@/components/OrderNotesEditor";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const role = await getSessionRole();
  // Walaja-era page, rewritten in phase 3 (docs/PLAN.md). Until then it reads
  // the order row untyped.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const order = (await sql`SELECT * FROM orders WHERE id = ${id}`)[0] as Record<string, any> | undefined;
  if (!order) notFound();
  const items = (await sql`SELECT * FROM order_items WHERE order_id = ${id} ORDER BY id`) as OrderItem[];
  const products = (await sql`SELECT * FROM products ORDER BY sort_order, id`).map((p) => ({
    ...p,
    price: Number(p.price),
  })) as Product[];
  const suppliers = (await sql`SELECT * FROM suppliers WHERE is_active = TRUE ORDER BY sort_order, id`) as Supplier[];

  const whatsappReminderLink = "";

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
