import { NextRequest, NextResponse } from "next/server";
import { pick, updateRow } from "@/lib/fields";
import { PURCHASE_ITEM_FIELDS } from "../spec";

export const dynamic = "force-dynamic";

// Deactivate rather than delete: order lines snapshot purchase_item_id.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const values = pick(await req.json().catch(() => ({})), PURCHASE_ITEM_FIELDS);
  if ("name" in values && !values.name) return NextResponse.json({ error: "שם נדרש" }, { status: 400 });
  await updateRow("purchase_items", Number(params.id), values);
  return NextResponse.json({ ok: true });
}
