import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { CashTransferEntityType, cashTransferSideLabel, dateKey } from "@/lib/types";

export const dynamic = "force-dynamic";

function csvField(value: unknown): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET() {
  const rows = await sql`
    SELECT t.delivery_date, t.from_type, t.to_type, t.amount, t.notes,
           fv.name AS from_volunteer_name, fs.name AS from_supplier_name,
           tv.name AS to_volunteer_name, ts.name AS to_supplier_name
    FROM cash_transfers t
    LEFT JOIN users fv ON fv.id = t.from_volunteer_id
    LEFT JOIN suppliers fs ON fs.id = t.from_supplier_id
    LEFT JOIN users tv ON tv.id = t.to_volunteer_id
    LEFT JOIN suppliers ts ON ts.id = t.to_supplier_id
    ORDER BY t.delivery_date DESC, t.id DESC`;

  const header = ["תאריך", "מקור", "יעד", "סכום", "הערות"];
  const lines = [header.map(csvField).join(",")];
  for (const r of rows) {
    const fromLabel = cashTransferSideLabel(
      r.from_type as CashTransferEntityType,
      (r.from_volunteer_name as string) || null,
      (r.from_supplier_name as string) || null
    );
    const toLabel = cashTransferSideLabel(
      r.to_type as CashTransferEntityType,
      (r.to_volunteer_name as string) || null,
      (r.to_supplier_name as string) || null
    );
    lines.push([dateKey(r.delivery_date), fromLabel, toLabel, Number(r.amount), r.notes].map(csvField).join(","));
  }

  // Leading BOM so Excel opens the UTF-8 Hebrew text correctly.
  const csv = "﻿" + lines.join("\r\n") + "\r\n";
  const date = new Date().toISOString().slice(0, 10);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="cash-transfers-${date}.csv"`,
    },
  });
}
