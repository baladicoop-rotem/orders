import { NextRequest, NextResponse } from "next/server";
import { pick, updateRow } from "@/lib/fields";
import { SUPPLIER_FIELDS } from "../spec";

export const dynamic = "force-dynamic";

// No DELETE: suppliers are deactivated (is_active), since products, order
// lines and wallet entries point at them.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const values = pick(await req.json().catch(() => ({})), SUPPLIER_FIELDS);
  if ("name" in values && !values.name) return NextResponse.json({ error: "שם נדרש" }, { status: 400 });
  await updateRow("suppliers", Number(params.id), values);
  return NextResponse.json({ ok: true });
}
