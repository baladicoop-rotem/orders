import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getSessionRole } from "@/lib/auth";
import { CashTransferEntityType } from "@/lib/types";

export const dynamic = "force-dynamic";

const FROM_TYPES = new Set<CashTransferEntityType>(["volunteer", "customers", "kupa", "supplier", "packaging"]);
const TO_TYPES = new Set<CashTransferEntityType>([
  "supplier",
  "kupa",
  "customers",
  "volunteer",
  "packaging",
  "other_expense",
]);

export async function POST(req: NextRequest) {
  const role = await getSessionRole();
  const b = await req.json().catch(() => ({}));
  const deliveryDate = String(b.delivery_date || "");
  const fromType = b.from_type as CashTransferEntityType;
  const toType = b.to_type as CashTransferEntityType;
  const amount = Number(b.amount) || 0;
  const notes = String(b.notes || "");

  if (!deliveryDate || !FROM_TYPES.has(fromType) || !TO_TYPES.has(toType)) {
    return NextResponse.json({ error: "חסרים פרטי סבב/מקור/יעד" }, { status: 400 });
  }

  let fromVolunteerId = fromType === "volunteer" ? Number(b.from_volunteer_id) || null : null;
  let toVolunteerId = toType === "volunteer" ? Number(b.to_volunteer_id) || null : null;
  const fromSupplierId = fromType === "supplier" ? Number(b.from_supplier_id) || null : null;
  const toSupplierId = toType === "supplier" ? Number(b.to_supplier_id) || null : null;

  // Volunteers can only ever record a transfer where they're on one of the
  // two ends, under their own name — never trust a client-submitted
  // volunteer id for non-admins (defense in depth on top of the middleware
  // allowlist). A transfer with no volunteer on either side (e.g. straight
  // קופה-to-supplier) doesn't pass through a specific person's hands, so
  // it's admin-only.
  if (!role?.isAdmin) {
    if (fromType !== "volunteer" && toType !== "volunteer") {
      return NextResponse.json({ error: "רק מנהל/ת יכולים לרשום העברה בלי מתנדב/ת בצד כלשהו" }, { status: 403 });
    }
    if (fromType === "volunteer") fromVolunteerId = role?.userId ?? null;
    if (toType === "volunteer") toVolunteerId = role?.userId ?? null;
  }

  if (
    (fromType === "volunteer" && !fromVolunteerId) ||
    (fromType === "supplier" && !fromSupplierId) ||
    (toType === "volunteer" && !toVolunteerId) ||
    (toType === "supplier" && !toSupplierId)
  ) {
    return NextResponse.json({ error: "חסרים פרטי סבב/מקור/יעד" }, { status: 400 });
  }

  await sql`
    INSERT INTO cash_transfers
      (delivery_date, from_type, from_volunteer_id, from_supplier_id, to_type, to_volunteer_id, to_supplier_id, amount, notes)
    VALUES
      (${deliveryDate}, ${fromType}, ${fromVolunteerId}, ${fromSupplierId}, ${toType}, ${toVolunteerId}, ${toSupplierId}, ${amount}, ${notes})`;

  return NextResponse.json({ ok: true });
}
