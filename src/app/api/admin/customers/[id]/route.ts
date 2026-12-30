import { NextRequest, NextResponse } from "next/server";
import { pick, updateRow } from "@/lib/fields";
import { normalizePhone } from "@/lib/domain";
import { phoneOwner } from "@/lib/customers";
import { CUSTOMER_FIELDS } from "../spec";

export const dynamic = "force-dynamic";

// The duty-participant flag affects future orders only: existing orders
// keep their own snapshot (orders.duty_participant). No DELETE: customers
// are deactivated, keeping history and balance (spec 4.3).
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const values = pick(await req.json().catch(() => ({})), CUSTOMER_FIELDS);
  if ("name" in values && !values.name) return NextResponse.json({ error: "שם נדרש" }, { status: 400 });
  if ("phone" in values) {
    const phone = String(values.phone || "");
    if (phone && (await phoneOwner(phone, id))) {
      return NextResponse.json({ error: "מספר הטלפון כבר שייך ללקוח אחר" }, { status: 409 });
    }
    values.phone_digits = normalizePhone(phone);
  }
  await updateRow("customers", id, values);
  return NextResponse.json({ ok: true });
}
