import { NextRequest, NextResponse } from "next/server";
import { insertRow, pick } from "@/lib/fields";
import { PURCHASE_ITEM_FIELDS } from "./spec";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const values = pick(await req.json().catch(() => ({})), PURCHASE_ITEM_FIELDS);
  if (!values.name || !values.supplier_id) return NextResponse.json({ error: "שם וספק נדרשים" }, { status: 400 });
  const id = await insertRow("purchase_items", values);
  return NextResponse.json({ ok: true, id });
}
