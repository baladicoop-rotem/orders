import { NextRequest, NextResponse } from "next/server";
import { insertRow, pick } from "@/lib/fields";
import { normalizePhone } from "@/lib/domain";
import { phoneOwner } from "@/lib/customers";
import { CUSTOMER_FIELDS } from "./spec";

export const dynamic = "force-dynamic";

// A customer added by an admin is active unless the form says otherwise.
export async function POST(req: NextRequest) {
  const values = pick(await req.json().catch(() => ({})), CUSTOMER_FIELDS);
  if (!values.name) return NextResponse.json({ error: "שם נדרש" }, { status: 400 });
  const phone = String(values.phone || "");
  if (phone && (await phoneOwner(phone))) {
    return NextResponse.json({ error: "מספר הטלפון כבר שייך ללקוח אחר" }, { status: 409 });
  }
  const id = await insertRow("customers", {
    status: "active",
    ...values,
    phone_digits: normalizePhone(phone),
  });
  return NextResponse.json({ ok: true, id });
}
