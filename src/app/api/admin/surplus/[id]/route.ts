// Edit a surplus item: quantity, shown in the shop, note, or donate some of
// what's left ("נתרם", no money moves). Remaining is always computed:
// quantity - sold (order lines) - donated.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

async function load(id: number) {
  const rows = await sql`
    SELECT s.quantity, s.quantity_donated,
           COALESCE((SELECT SUM(oi.quantity) FROM order_items oi WHERE oi.surplus_item_id = s.id), 0)::int AS sold
    FROM surplus_items s WHERE s.id = ${id}`;
  return rows[0] as { quantity: number; quantity_donated: number; sold: number } | undefined;
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const s = await load(id);
  if (!s) return NextResponse.json({ error: "לא נמצא" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  let quantity = s.quantity;
  let donated = s.quantity_donated;
  if (b.quantity !== undefined) quantity = Math.trunc(Number(b.quantity));
  if (b.donate !== undefined) donated += Math.trunc(Number(b.donate));
  if (b.donated !== undefined) donated = Math.trunc(Number(b.donated));
  if (!Number.isFinite(quantity) || !Number.isFinite(donated) || donated < 0) {
    return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });
  }
  if (quantity < s.sold + donated) {
    return NextResponse.json({ error: `כבר נמכרו ${s.sold} ונתרמו ${donated}: הכמות לא יכולה להיות קטנה מ-${s.sold + donated}` }, { status: 400 });
  }
  await sql`
    UPDATE surplus_items SET quantity = ${quantity}, quantity_donated = ${donated},
      show_in_shop = COALESCE(${typeof b.showInShop === "boolean" ? b.showInShop : null}::boolean, show_in_shop),
      note = COALESCE(${typeof b.note === "string" ? b.note.trim() : null}::text, note)
    WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}

// Only an item nothing was sold from can be deleted; otherwise donate or hide it.
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const s = await load(id);
  if (!s) return NextResponse.json({ ok: true });
  if (s.sold > 0) return NextResponse.json({ error: "כבר נמכר מהעודף הזה. אפשר לסמן את השאר כנתרם או להסתיר מהחנות." }, { status: 409 });
  await sql`DELETE FROM surplus_items WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}
