import { NextRequest, NextResponse } from "next/server";
import { insertRow, pick } from "@/lib/fields";
import { PRODUCT_FIELDS, productError } from "./spec";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const values = pick(await req.json().catch(() => ({})), PRODUCT_FIELDS);
  const err = productError(values, true);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  const id = await insertRow("products", values);
  return NextResponse.json({ ok: true, id });
}
