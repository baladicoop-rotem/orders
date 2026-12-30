// Add a surplus item by hand (spec 4.11), e.g. something left over that the
// purchase plan didn't predict.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const roundId = Number(b.roundId);
  const productId = Number(b.productId);
  const quantity = Math.trunc(Number(b.quantity));
  if (!roundId || !productId) return NextResponse.json({ error: "יש לבחור סבב ומוצר" }, { status: 400 });
  if (!(quantity > 0)) return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });
  const rows = await sql`
    INSERT INTO surplus_items (round_id, product_id, quantity, note, show_in_shop)
    VALUES (${roundId}, ${productId}, ${quantity}, ${String(b.note || "").trim()}, ${b.showInShop !== false})
    RETURNING id`;
  return NextResponse.json({ ok: true, id: rows[0].id });
}
