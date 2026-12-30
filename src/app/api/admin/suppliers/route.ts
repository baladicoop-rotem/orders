import { NextRequest, NextResponse } from "next/server";
import { insertRow, pick } from "@/lib/fields";
import { SUPPLIER_FIELDS } from "./spec";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const values = pick(await req.json().catch(() => ({})), SUPPLIER_FIELDS);
  if (!values.name) return NextResponse.json({ error: "שם נדרש" }, { status: 400 });
  const id = await insertRow("suppliers", values);
  return NextResponse.json({ ok: true, id });
}
