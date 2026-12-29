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

// A volunteer may edit/delete a transfer only if the EXISTING row already has
// them on one side — checked against what's actually stored, not what the
// request claims, so a volunteer can't hijack someone else's transfer by
// just submitting their own id in the body. Admins may edit/delete anything.
async function canMutate(id: number, role: { userId: number; isAdmin: boolean } | null): Promise<boolean> {
  if (role?.isAdmin) return true;
  if (!role) return false;
  const rows = await sql`
    SELECT from_type, from_volunteer_id, to_type, to_volunteer_id FROM cash_transfers WHERE id = ${id}`;
  const row = rows[0];
  if (!row) return false;
  return (
    (row.from_type === "volunteer" && row.from_volunteer_id === role.userId) ||
    (row.to_type === "volunteer" && row.to_volunteer_id === role.userId)
  );
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const role = await getSessionRole();
  if (!(await canMutate(id, role))) {
    return NextResponse.json({ error: "ניתן לערוך רק העברות שאת/ה צד בהן" }, { status: 403 });
  }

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

  // Same "never trust a client-submitted volunteer id, and never allow a
  // transfer with no volunteer leg at all" rule as POST — a volunteer can
  // reshape their own transfer (amount, notes, even which side they're on),
  // but can't reassign it to someone else or turn it into an admin-only
  // transfer with no volunteer leg.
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

  // A manually-edited row no longer reflects what the auto-fill actually
  // generated, so it loses the "אוטומטי" badge — otherwise an admin's
  // correction would still look machine-generated, and the auto-fill route's
  // "already ran for this round" check (based on is_auto_filled rows
  // existing) would keep counting a row nobody would recognize as automatic
  // anymore.
  await sql`
    UPDATE cash_transfers
    SET delivery_date = ${deliveryDate},
        from_type = ${fromType}, from_volunteer_id = ${fromVolunteerId}, from_supplier_id = ${fromSupplierId},
        to_type = ${toType}, to_volunteer_id = ${toVolunteerId}, to_supplier_id = ${toSupplierId},
        amount = ${amount}, notes = ${notes}, is_auto_filled = FALSE
    WHERE id = ${id}`;

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const role = await getSessionRole();
  if (!(await canMutate(id, role))) {
    return NextResponse.json({ error: "ניתן למחוק רק העברות שאת/ה צד בהן" }, { status: 403 });
  }
  await sql`DELETE FROM cash_transfers WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}
