import { NextRequest, NextResponse } from "next/server";
import { sql, getSetting } from "@/lib/db";
import { dateKey, nextThursday } from "@/lib/types";
import { getOrderWithPickup, sendConfirmationEmail, sendVerificationCodeEmail } from "@/lib/emails";
import { randomInt } from "crypto";

export const dynamic = "force-dynamic";

type IncomingItem = { productId: number; qty: number };

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const roundTypeId = Number(body.roundTypeId);
    const customerName = String(body.customerName || "").trim();
    const phone = String(body.phone || "").trim();
    const email = String(body.email || "").trim();
    const notes = String(body.notes || "").trim();
    const isHomeDelivery = Boolean(body.isHomeDelivery);
    const deliveryAddress = String(body.deliveryAddress || "").trim();
    const pickupPointId = body.pickupPointId ? Number(body.pickupPointId) : null;
    const items: IncomingItem[] = Array.isArray(body.items) ? body.items : [];

    if (!roundTypeId) {
      return NextResponse.json({ error: "חסר סבב הזמנה" }, { status: 400 });
    }
    if (!customerName || !phone || !email) {
      return NextResponse.json({ error: "חסרים פרטים אישיים" }, { status: 400 });
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return NextResponse.json({ error: "כתובת אימייל לא תקינה" }, { status: 400 });
    }
    if (!items.length) {
      return NextResponse.json({ error: "הסל ריק" }, { status: 400 });
    }
    if (isHomeDelivery && !deliveryAddress) {
      return NextResponse.json({ error: "חסרה כתובת למשלוח" }, { status: 400 });
    }
    if (!isHomeDelivery && !pickupPointId) {
      return NextResponse.json({ error: "יש לבחור נקודת איסוף" }, { status: 400 });
    }

    const roundRows = await sql`SELECT * FROM round_types WHERE id = ${roundTypeId}`;
    const roundType = roundRows[0];
    if (!roundType || !roundType.ordering_open) {
      return NextResponse.json({ error: "ההזמנות סגורות כרגע" }, { status: 403 });
    }
    if (isHomeDelivery && !roundType.allow_home_delivery) {
      return NextResponse.json({ error: "משלוח עד הבית אינו זמין בסבב זה" }, { status: 400 });
    }
    if (!isHomeDelivery) {
      const pointRows = await sql`
        SELECT id FROM pickup_points WHERE id = ${pickupPointId} AND round_type_id = ${roundTypeId} AND is_active = TRUE`;
      if (!pointRows.length) {
        return NextResponse.json({ error: "נקודת האיסוף אינה שייכת לסבב זה" }, { status: 400 });
      }
    }

    // Fetch products from DB — prices/limits come from server, not client.
    // Excludes products not available in this round type.
    const ids = items.map((i) => i.productId);
    const [products, packagingRateSetting] = await Promise.all([
      sql`
        SELECT p.id, p.name_he, p.name_ar, p.price, p.max_qty, p.has_packaging_deduction,
               COALESCE(s.name, '') AS supplier, s.id AS supplier_id
        FROM products p LEFT JOIN suppliers s ON p.supplier_id = s.id
        WHERE p.id = ANY(${ids}) AND p.is_available = TRUE
        AND NOT EXISTS (
          SELECT 1 FROM product_round_exclusions e WHERE e.product_id = p.id AND e.round_type_id = ${roundTypeId}
        )`,
      getSetting("packaging_deduction_amount"),
    ]);
    const packagingRate = Number(packagingRateSetting) || 0;
    const byId = new Map(products.map((p) => [p.id as number, p]));

    let total = 0;
    const lines: { p: (typeof products)[number]; qty: number }[] = [];
    for (const item of items) {
      const p = byId.get(item.productId);
      if (!p) {
        return NextResponse.json({ error: "אחד המוצרים אינו זמין בסבב זה" }, { status: 409 });
      }
      const qty = Math.max(1, Math.min(Number(item.qty) || 1, p.max_qty as number));
      total += Number(p.price) * qty;
      lines.push({ p, qty });
    }

    // A customer is "new" if no customers row has this phone. Compare digits
    // only, so "050-1234567" and "0501234567" count as the same person.
    const phoneDigits = phone.replace(/\D/g, "");
    const emailKey = email.toLowerCase();
    const existingCustomer = await sql`
      SELECT id FROM customers
      WHERE phone <> '' AND regexp_replace(phone, '[^0-9]', '', 'g') = ${phoneDigits}
      ORDER BY id LIMIT 1`;
    const isNewCustomer = !existingCustomer.length;

    // New customers have to verify their email with a one-time code first.
    // Step 1: no code yet (or a resend was asked for): email a code and tell
    // the client to ask for it. Step 2: the client resubmits the same order
    // with the code.
    if (isNewCustomer) {
      const submittedCode = String(body.verificationCode || "").trim();
      if (!submittedCode || body.resendCode) {
        const recent = await sql`
          SELECT COUNT(*)::int AS n,
                 COALESCE(MAX(created_at) > NOW() - INTERVAL '60 seconds', FALSE) AS too_soon
          FROM customer_verification_codes
          WHERE email = ${emailKey} AND created_at > NOW() - INTERVAL '1 hour'`;
        if ((recent[0].n as number) >= 5) {
          return NextResponse.json(
            { error: "נשלחו יותר מדי קודי אימות. יש לנסות שוב בעוד שעה." },
            { status: 429 }
          );
        }
        // Throttle: within 60s of the last code, the one already sent stays valid.
        if (!recent[0].too_soon) {
          const code = String(randomInt(100000, 1000000));
          await sql`
            INSERT INTO customer_verification_codes (phone, email, code, expires_at)
            VALUES (${phoneDigits}, ${emailKey}, ${code}, NOW() + INTERVAL '15 minutes')`;
          try {
            await sendVerificationCodeEmail(email, code);
          } catch (e) {
            console.error("verification email failed", e);
            return NextResponse.json({ error: "שליחת קוד האימות נכשלה. יש לבדוק את כתובת האימייל." }, { status: 500 });
          }
        }
        return NextResponse.json({ needsVerification: true });
      }

      const codeRows = await sql`
        SELECT id, code, attempts FROM customer_verification_codes
        WHERE email = ${emailKey} AND phone = ${phoneDigits} AND expires_at > NOW()
        ORDER BY id DESC LIMIT 1`;
      const codeRow = codeRows[0];
      if (!codeRow || (codeRow.attempts as number) >= 5) {
        return NextResponse.json(
          { error: "קוד האימות פג תוקף. יש לבקש קוד חדש.", needsVerification: true },
          { status: 400 }
        );
      }
      if (codeRow.code !== submittedCode) {
        await sql`UPDATE customer_verification_codes SET attempts = attempts + 1 WHERE id = ${codeRow.id}`;
        return NextResponse.json({ error: "קוד האימות שגוי", needsVerification: true }, { status: 400 });
      }
      await sql`DELETE FROM customer_verification_codes WHERE email = ${emailKey}`;
    }

    let customerId: number;
    if (!isNewCustomer) {
      customerId = existingCustomer[0].id as number;
      await sql`UPDATE customers SET name = ${customerName}, email = ${email} WHERE id = ${customerId}`;
    } else {
      // first_round_type_id is written only on insert. The ON CONFLICT is a
      // guard against two orders with the same phone arriving at once.
      const customerRows = await sql`
        INSERT INTO customers (name, phone, email, first_round_type_id)
        VALUES (${customerName}, ${phone}, ${email}, ${roundTypeId})
        ON CONFLICT (phone) WHERE phone <> ''
        DO UPDATE SET name = ${customerName}, email = ${email}
        RETURNING id`;
      customerId = customerRows[0].id as number;
    }

    const deliveryDate = roundType.next_delivery_date
      ? dateKey(roundType.next_delivery_date)
      : roundType.slug === "regular"
        ? nextThursday()
        : null;
    if (!deliveryDate) {
      return NextResponse.json({ error: "לא הוגדר תאריך לסבב זה" }, { status: 400 });
    }

    const orderRows = await sql`
      INSERT INTO orders (order_number, customer_id, customer_name, phone, email,
                          pickup_point_id, is_home_delivery, delivery_address, notes,
                          total_amount, delivery_date, round_type_id)
      VALUES (nextval('order_number_seq'), ${customerId}, ${customerName}, ${phone}, ${email},
              ${isHomeDelivery ? null : pickupPointId}, ${isHomeDelivery}, ${deliveryAddress}, ${notes},
              ${total}, ${deliveryDate}, ${roundTypeId})
      RETURNING id, order_number`;
    const orderId = orderRows[0].id as number;
    const orderNumber = orderRows[0].order_number as number;

    for (const { p, qty } of lines) {
      const packagingDeduction = p.has_packaging_deduction ? packagingRate : 0;
      await sql`
        INSERT INTO order_items (order_id, product_id, product_name_he, product_name_ar, supplier, supplier_id, unit_price, packaging_deduction, quantity)
        VALUES (${orderId}, ${p.id}, ${p.name_he}, ${p.name_ar}, ${p.supplier}, ${p.supplier_id}, ${p.price}, ${packagingDeduction}, ${qty})`;
    }

    // Send confirmation email — order stays valid even if email fails
    try {
      const order = await getOrderWithPickup(orderId);
      if (order) await sendConfirmationEmail(order, { isNewCustomer });
    } catch (e) {
      console.error("confirmation email failed", e);
    }

    return NextResponse.json({ ok: true, orderNumber, isNewCustomer });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "שגיאה בשמירת ההזמנה" }, { status: 500 });
  }
}
