import { sql, getSetting } from "./db";
import { sendMail } from "./mailer";
import { formatDateHe, formatPrice, formatWeekdayHe } from "./types";
import { WHATSAPP_GROUP_LINKS } from "./whatsapp";

type OrderWithDetails = {
  id: number;
  order_number: number;
  customer_name: string;
  phone: string;
  email: string;
  is_home_delivery: boolean;
  delivery_address: string;
  notes: string;
  round_type_id: number;
  pickup_point_id: number | null;
  total_amount: string | number;
  volunteer_id: number | null;
  delivery_date: string | null;
  confirmation_sent_at: string | null;
  reminder_sent_at: string | null;
  created_at: string;
  pickup_name?: string | null;
  pickup_contact?: string | null;
  pickup_address?: string | null;
  pickup_phone?: string | null;
  pickup_hours?: string | null;
  pickup_instructions?: string | null;
  round_slug?: string;
};

async function orderItems(orderId: number) {
  return sql`SELECT product_name_he, quantity, unit_price FROM order_items WHERE order_id = ${orderId} ORDER BY id`;
}

export const wrap = (body: string) => `
<div dir="rtl" style="font-family: Arial, sans-serif; font-size: 15px; line-height: 1.7; color: #222; max-width: 600px;">
${body}
</div>`;

export async function sendVerificationCodeEmail(email: string, code: string) {
  const html = wrap(`
<p>שלום,</p>
<p>קוד האימות להשלמת ההזמנה שלך הוא:</p>
<p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; direction: ltr; text-align: right;">${code}</p>
<p>הקוד תקף ל-15 דקות. אם לא ביקשת קוד, אפשר להתעלם מהמייל הזה.</p>
<p>צוות המשלוחים</p>`);
  await sendMail(email, `קוד אימות: ${code} — בלדי בקטמון`, html);
}

export async function sendConfirmationEmail(
  order: OrderWithDetails,
  opts: { isNewCustomer?: boolean } = {}
) {
  const groupLink = opts.isNewCustomer ? WHATSAPP_GROUP_LINKS[order.round_slug || ""] : undefined;
  const groupHtml = groupLink
    ? `<p>נשמח לצרף אותך לקבוצת הווטסאפ שלנו. שם מתפרסמים עדכונים על הסבבים הבאים:<br/><a href="${groupLink}">להצטרפות לקבוצה</a></p>`
    : "";
  const items = await orderItems(order.id);
  const pickupStart = await getSetting("pickup_start_time");
  const deliveryRange = await getSetting("delivery_time_range");
  const dateStr = order.delivery_date
    ? `${formatWeekdayHe(order.delivery_date)} ${formatDateHe(order.delivery_date)}`
    : "בקרוב";
  const timeStr = order.is_home_delivery
    ? `משלוח בין השעות ${deliveryRange || "18:00-20:00"}`
    : `איסוף ${order.pickup_hours || `החל מהשעה ${pickupStart || "19:00"}`}`;

  const itemsHtml = items
    .map((i) => `<div>${i.quantity} ${i.product_name_he} — ${formatPrice(i.quantity * Number(i.unit_price))}</div>`)
    .join("");
  const dest = order.is_home_delivery
    ? `<p>ביקשת משלוח עד הבית לכתובת: ${order.delivery_address}</p>`
    : `<p>בחרת בנקודת איסוף: <b>${order.pickup_name}</b> (אצל ${order.pickup_contact}, ${order.pickup_address}, ${order.pickup_phone})</p>`;

  const html = wrap(`
<p>שלום ${order.customer_name},</p>
<p>תודה על ההזמנה מהכפר!</p>
<p>המשלוח/איסוף יהיה ב${dateStr} (${timeStr})</p>
${dest}
<p><b>להלן סיכום הזמנתך (מס' ${order.order_number}):</b></p>
${itemsHtml}
<p><b>סכום לתשלום: ${formatPrice(Number(order.total_amount))}</b></p>
<p>התשלום הוא עם קבלת ההזמנה שלך. הוא מגיע במלואו למשפחות בכפר ולכן נעדיף לקבל אותו במזומן ובסכום מדויק ככל שניתן.</p>
${groupHtml}
<p>בכל שאלה מוזמנים לפנות אלינו,<br/>צוות המשלוחים</p>`);

  await sendMail(order.email, `אישור הזמנה מס' ${order.order_number} — בלדי בקטמון`, html);
  await sql`UPDATE orders SET confirmation_sent_at = NOW() WHERE id = ${order.id}`;
}

export async function sendReminderEmail(order: OrderWithDetails) {
  const deliveryRange = await getSetting("delivery_time_range");
  const dateStr = order.delivery_date
    ? `${formatWeekdayHe(order.delivery_date)} (${formatDateHe(order.delivery_date)})`
    : "בקרוב";
  const returnItemsLine =
    order.round_slug === "tel_aviv"
      ? ""
      : `<p><b>חשוב:</b> במידה והשארנו בטעות בהזמנה קודמת שלכם קרחומים נשמח מאד לקבל אותם בחזרה. נשמח גם לקבל כלי פלסטיק רחוצים או סלים לשימוש חוזר.</p>`;
  let html: string;

  if (order.is_home_delivery) {
    html = wrap(`
<p>שלום ${order.customer_name},</p>
<p>תודה על ההזמנה שלך מהכפר.</p>
<p>המשלוח יהיה ב${dateStr} בין השעות ${deliveryRange || "18:00-20:00"}. נשתדל להתריע מעט קודם.<br/>
אם טווח הזמן לא נוח לכם/ן, אנא ידעו אותנו.</p>
${returnItemsLine}
<p>התשלום מגיע במלואו למשפחות בכפר ולכן נבקש לקבל אותו במזומן (אם אפשר להביא סכום מדויק זה יקל עלינו).<br/>
<b>הסכום לתשלום הוא ${formatPrice(Number(order.total_amount))}</b></p>
<p>כשנגיע אליכם/ן נתקשר כדי שתפגשו אותנו ברחוב — זה מאד יקל עלינו.</p>
<p>תודה,<br/>צוות המשלוחים</p>`);
  } else {
    html = wrap(`
<p>שלום ${order.customer_name},</p>
<p>תודה על ההזמנה שלך מהכפר.</p>
<p>תוכל/י לאסוף את ההזמנה שלך ב${dateStr} ${order.pickup_hours || ""} אצל ${order.pickup_contact}, ${order.pickup_address}. טלפון ${order.pickup_phone}.</p>
${order.pickup_instructions ? `<p>${order.pickup_instructions}</p>` : ""}
<p>נא להביא איתכם סל או ארגז לקחת בו את ההזמנה שלכם.</p>
${returnItemsLine}
<p>התשלום מגיע במלואו למשפחות בכפר ולכן נבקש לקבל אותו במזומן (אם אפשר להביא סכום מדויק זה יקל עלינו).<br/>
<b>הסכום לתשלום הוא ${formatPrice(Number(order.total_amount))}</b></p>
<p>תודה,<br/>צוות המשלוחים</p>`);
  }

  await sendMail(order.email, `תזכורת: ההזמנה שלך מבלדי בקטמון מגיעה ב${dateStr}`, html);
  await sql`UPDATE orders SET reminder_sent_at = NOW() WHERE id = ${order.id}`;
}

// Plain-text sibling of sendReminderEmail for the WhatsApp click-to-chat link
// (see waLink() in src/lib/whatsapp.ts). Only builds the message text — it
// never sends anything or touches the DB, since there's no way to confirm
// the admin actually pressed send inside WhatsApp after the link opens.
export async function buildReminderWhatsAppText(order: OrderWithDetails): Promise<string> {
  const deliveryRange = await getSetting("delivery_time_range");
  const dateStr = order.delivery_date
    ? `${formatWeekdayHe(order.delivery_date)} (${formatDateHe(order.delivery_date)})`
    : "בקרוב";
  const important =
    "*חשוב:* במידה והשארנו בטעות בהזמנה קודמת שלכם קרחומים נשמח מאד לקבל אותם בחזרה. נשמח גם לקבל כלי פלסטיק רחוצים או סלים לשימוש חוזר.";
  const paymentLine = `התשלום מגיע במלואו למשפחות בכפר ולכן נבקש לקבל אותו במזומן (אם אפשר להביא סכום מדויק זה יקל עלינו).\n*הסכום לתשלום הוא ${formatPrice(Number(order.total_amount))}*`;

  if (order.is_home_delivery) {
    return [
      `שלום ${order.customer_name}, תודה על ההזמנה שלך מהכפר.`,
      `המשלוח יהיה ב${dateStr} בין השעות ${deliveryRange || "18:00-20:00"}. נשתדל להתריע מעט קודם.\nאם טווח הזמן לא נוח לכם/ן, אנא ידעו אותנו.`,
      important,
      paymentLine,
      "כשנגיע אליכם/ן נתקשר כדי שתפגשו אותנו ברחוב — זה מאד יקל עלינו.",
      "תודה,\nצוות המשלוחים",
    ].join("\n\n");
  }

  return [
    `שלום ${order.customer_name}, תודה על ההזמנה שלך מהכפר.`,
    `תוכל/י לאסוף את ההזמנה שלך ב${dateStr} ${order.pickup_hours || ""} אצל ${order.pickup_contact}, ${order.pickup_address}. טלפון ${order.pickup_phone}.` +
      (order.pickup_instructions ? `\n${order.pickup_instructions}` : ""),
    "נא להביא איתכם סל או ארגז לקחת בו את ההזמנה שלכם.",
    important,
    paymentLine,
    "תודה,\nצוות המשלוחים",
  ].join("\n\n");
}

export async function getOrderWithPickup(orderId: number): Promise<OrderWithDetails | null> {
  const rows = await sql`
    SELECT o.*, p.neighborhood AS pickup_name, p.contact_name AS pickup_contact, p.address AS pickup_address,
           p.phone AS pickup_phone, p.pickup_hours, p.instructions AS pickup_instructions, r.slug AS round_slug
    FROM orders o LEFT JOIN pickup_points p ON o.pickup_point_id = p.id
    JOIN round_types r ON o.round_type_id = r.id
    WHERE o.id = ${orderId}`;
  return rows.length ? (rows[0] as OrderWithDetails) : null;
}

export async function getOrdersWithPickupByDate(deliveryDate: string): Promise<OrderWithDetails[]> {
  const rows = await sql`
    SELECT o.*, p.neighborhood AS pickup_name, p.contact_name AS pickup_contact, p.address AS pickup_address,
           p.phone AS pickup_phone, p.pickup_hours, p.instructions AS pickup_instructions, r.slug AS round_slug
    FROM orders o LEFT JOIN pickup_points p ON o.pickup_point_id = p.id
    JOIN round_types r ON o.round_type_id = r.id
    WHERE o.delivery_date = ${deliveryDate}
    ORDER BY o.order_number`;
  return rows as OrderWithDetails[];
}
