"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CASH_TRANSFER_TYPE_LABELS,
  CashTransfer,
  CashTransferEntityType,
  Supplier,
  User,
  cashTransferSideLabel,
  dateKey,
  formatPrice,
  roundDateLabel,
} from "@/lib/types";
import { RoundSummaryRow, SupplierBalance } from "@/lib/reports";
import RoundDateSelect from "@/components/RoundDateSelect";
import KupaCashCountInput from "@/components/KupaCashCountInput";

const input = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm w-full";

const FROM_TYPES: CashTransferEntityType[] = ["volunteer", "customers", "kupa", "supplier", "packaging"];
const TO_TYPES: CashTransferEntityType[] = ["supplier", "kupa", "customers", "volunteer", "packaging", "other_expense"];

function TransferForm({
  dates,
  volunteers,
  suppliers,
  initial,
  defaultDate,
  isAdmin,
  selfUserId,
  onDone,
}: {
  dates: { delivery_date: string; round_slug: string }[];
  volunteers: User[];
  suppliers: Supplier[];
  initial?: CashTransfer;
  defaultDate?: string;
  isAdmin: boolean;
  selfUserId: number;
  onDone: () => void;
}) {
  const self = volunteers.find((v) => v.id === selfUserId);
  // Sorted alphabetically wherever a volunteer is picked from a dropdown —
  // the incoming prop order is sort_order (an admin-configurable manual
  // order used elsewhere), not name order.
  const sortedVolunteers = [...volunteers].sort((a, b) => a.name.localeCompare(b.name, "he"));
  // Adding or editing as a non-admin: whichever side ends up type
  // "volunteer" is locked to the caller's own identity, never a free choice
  // — matches the server-side force-set in POST/PATCH
  // /api/admin/cash-transfers(/[id]). The parent only lets a volunteer reach
  // the edit form for a transfer they're already a party to in the first
  // place (canMutate() re-checks this server-side regardless).
  const lockVolunteerSide = !isAdmin;

  const [deliveryDate, setDeliveryDate] = useState(
    initial ? dateKey(initial.delivery_date) : dateKey(defaultDate || dates[0]?.delivery_date || "")
  );
  const [fromType, setFromType] = useState<CashTransferEntityType>(initial?.from_type || "customers");
  const [fromVolunteerId, setFromVolunteerId] = useState(
    String(initial?.from_volunteer_id || (lockVolunteerSide ? self?.id : sortedVolunteers[0]?.id) || "")
  );
  const [fromSupplierId, setFromSupplierId] = useState(String(initial?.from_supplier_id || suppliers[0]?.id || ""));
  const [toType, setToType] = useState<CashTransferEntityType>(initial?.to_type || "volunteer");
  const [toVolunteerId, setToVolunteerId] = useState(
    String(initial?.to_volunteer_id || (lockVolunteerSide ? self?.id : sortedVolunteers[0]?.id) || "")
  );
  const [toSupplierId, setToSupplierId] = useState(String(initial?.to_supplier_id || suppliers[0]?.id || ""));
  const [amount, setAmount] = useState(String(initial?.amount ?? ""));
  const [notes, setNotes] = useState(initial?.notes || "");
  const [busy, setBusy] = useState(false);

  const needsVolunteerSide = lockVolunteerSide && fromType !== "volunteer" && toType !== "volunteer";
  const sameEntity =
    fromType === toType &&
    ((fromType === "volunteer" && fromVolunteerId === toVolunteerId) ||
      (fromType === "supplier" && fromSupplierId === toSupplierId) ||
      (fromType !== "volunteer" && fromType !== "supplier"));

  async function save() {
    if (!deliveryDate || needsVolunteerSide || sameEntity) return;
    setBusy(true);
    const body = JSON.stringify({
      delivery_date: deliveryDate,
      from_type: fromType,
      from_volunteer_id: fromType === "volunteer" ? Number(fromVolunteerId) : null,
      from_supplier_id: fromType === "supplier" ? Number(fromSupplierId) : null,
      to_type: toType,
      to_volunteer_id: toType === "volunteer" ? Number(toVolunteerId) : null,
      to_supplier_id: toType === "supplier" ? Number(toSupplierId) : null,
      amount: Number(amount) || 0,
      notes: notes.trim(),
    });
    if (initial) {
      await fetch(`/api/admin/cash-transfers/${initial.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body,
      });
    } else {
      await fetch("/api/admin/cash-transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
    }
    setBusy(false);
    onDone();
  }

  function volunteerField(
    type: CashTransferEntityType,
    value: string,
    setValue: (v: string) => void
  ) {
    if (type !== "volunteer") return null;
    if (lockVolunteerSide && self) return <p className="px-2 py-1.5 text-sm">{self.name}</p>;
    return (
      <select value={value} onChange={(e) => setValue(e.target.value)} className={input}>
        {sortedVolunteers.map((v) => (
          <option key={v.id} value={v.id}>{v.name}</option>
        ))}
      </select>
    );
  }

  function supplierField(type: CashTransferEntityType, value: string, setValue: (v: string) => void) {
    if (type !== "supplier") return null;
    return (
      <select value={value} onChange={(e) => setValue(e.target.value)} className={input}>
        {suppliers.map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </select>
    );
  }

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
      <div>
        <label className="text-xs text-stone-500">סבב</label>
        <select value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className={input}>
          {dates.map((d) => (
            <option key={dateKey(d.delivery_date)} value={dateKey(d.delivery_date)}>
              {roundDateLabel(dateKey(d.delivery_date), d.round_slug)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="text-xs text-stone-500">מקור</label>
        <select
          value={fromType}
          onChange={(e) => setFromType(e.target.value as CashTransferEntityType)}
          className={input}
        >
          {FROM_TYPES.map((t) => (
            <option key={t} value={t}>{CASH_TRANSFER_TYPE_LABELS[t]}</option>
          ))}
        </select>
        {volunteerField(fromType, fromVolunteerId, setFromVolunteerId)}
        {supplierField(fromType, fromSupplierId, setFromSupplierId)}
      </div>
      <div>
        <label className="text-xs text-stone-500">סכום (₪)</label>
        <input type="number" min="0" step="0.5" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} />
      </div>
      <div>
        <label className="text-xs text-stone-500">יעד</label>
        <select value={toType} onChange={(e) => setToType(e.target.value as CashTransferEntityType)} className={input}>
          {TO_TYPES.map((t) => (
            <option key={t} value={t}>{CASH_TRANSFER_TYPE_LABELS[t]}</option>
          ))}
        </select>
        {volunteerField(toType, toVolunteerId, setToVolunteerId)}
        {supplierField(toType, toSupplierId, setToSupplierId)}
      </div>
      <div>
        <label className="text-xs text-stone-500">הערות</label>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
      </div>
      <div className="flex flex-col gap-1 justify-end">
        {needsVolunteerSide && (
          <p className="text-xs text-red-600">חייבים לבחור את עצמך כמקור או כיעד</p>
        )}
        {sameEntity && <p className="text-xs text-red-600">המקור והיעד זהים</p>}
        <div className="flex gap-2">
          <button
            onClick={save}
            disabled={busy || needsVolunteerSide || sameEntity}
            className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
          >
            {busy ? "שומר..." : "שמירה"}
          </button>
          <button onClick={onDone} className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm">
            ביטול
          </button>
        </div>
      </div>
    </div>
  );
}

export default function BookkeepingManager({
  dates,
  volunteers,
  suppliers,
  transfers,
  supplierBalances,
  isAdmin,
  selfUserId,
  viewDate,
  ordersTotal,
  admins,
  roundSummaries,
  actualKupaAmount,
  previousActualKupaAmount,
  expectedByVolunteer,
}: {
  dates: { delivery_date: string; round_slug: string }[];
  volunteers: User[];
  suppliers: Supplier[];
  transfers: CashTransfer[];
  supplierBalances: SupplierBalance[];
  isAdmin: boolean;
  selfUserId: number;
  viewDate: string | null;
  ordersTotal: number;
  admins: { id: number; name: string; email: string }[];
  roundSummaries: RoundSummaryRow[];
  actualKupaAmount: number | null;
  previousActualKupaAmount: number | null;
  expectedByVolunteer: { id: number; name: string; amount: number }[];
}) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [autoFillBusy, setAutoFillBusy] = useState(false);
  const [checkResults, setCheckResults] = useState<{ label: string; ok: boolean; detail: string }[] | null>(null);
  // Stale results from a previous round shouldn't linger after switching.
  useEffect(() => {
    setCheckResults(null);
  }, [viewDate]);
  const [showEmailPanel, setShowEmailPanel] = useState(false);
  const [recipientIds, setRecipientIds] = useState<number[]>(admins.some((a) => a.id === selfUserId) ? [selfUserId] : []);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState("");
  const roundSlugByDate = new Map(dates.map((d) => [dateKey(d.delivery_date), d.round_slug]));
  const dateLabel = (iso: string) => roundDateLabel(dateKey(iso), roundSlugByDate.get(dateKey(iso)) || "regular");

  async function sendReport() {
    if (!viewDate || !recipientIds.length) return;
    setEmailBusy(true);
    setEmailMsg("");
    const res = await fetch("/api/admin/bookkeeping/email-report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delivery_date: viewDate, recipient_user_ids: recipientIds }),
    });
    const data = await res.json().catch(() => ({}));
    setEmailBusy(false);
    if (res.ok) {
      setEmailMsg(`הדו"ח נשלח (${data.sent}/${data.sent + data.failed}) ✓`);
    } else {
      setEmailMsg(data.error || "השליחה נכשלה");
    }
  }

  function toggleRecipient(id: number) {
    setRecipientIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  const done = () => {
    setEditingId(null);
    setAdding(false);
    router.refresh();
  };

  async function remove(id: number) {
    if (!confirm("למחוק את ההעברה? הפעולה אינה הפיכה.")) return;
    await fetch(`/api/admin/cash-transfers/${id}`, { method: "DELETE" });
    router.refresh();
  }

  async function runAutoFill() {
    if (!viewDate) return;
    if (
      !confirm(
        `ליצור אוטומטית עבור ${dateLabel(viewDate)}: העברה מהקופה לכל ספק (נטו קיזוזים), והעברה מאריזות למזמינים (סה״כ קיזוז אריזות אוטומטי)?`
      )
    ) {
      return;
    }
    setAutoFillBusy(true);
    const res = await fetch("/api/admin/cash-transfers/auto-fill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delivery_date: viewDate }),
    });
    const data = await res.json().catch(() => ({}));
    setAutoFillBusy(false);
    if (!res.ok) {
      alert(data.error || "שגיאה במילוי האוטומטי");
      return;
    }
    const lines = [
      `נוצרו ${data.suppliers.length} העברות מהקופה לספקים`,
      data.packagingAmount > 0 ? `נוצרה העברה מאריזות למזמינים: ${formatPrice(data.packagingAmount)}` : null,
      data.skippedSuppliers.length
        ? `דולגו ספקים (ללא ספק מקושר): ${data.skippedSuppliers.map((s: { name: string; amount: number }) => `${s.name} (${formatPrice(s.amount)})`).join(", ")}`
        : null,
      data.excludedSuppliers?.length
        ? `לא נוצרה העברה למשלמים מחוץ למערכת: ${data.excludedSuppliers.map((s: { name: string; amount: number }) => `${s.name} (${formatPrice(s.amount)})`).join(", ")}`
        : null,
    ].filter(Boolean);
    alert(lines.join("\n"));
    router.refresh();
  }

  // Mirrors canMutate() in /api/admin/cash-transfers/[id] — a volunteer sees
  // edit/delete only for a transfer that already has them on one side; the
  // server re-checks this regardless, so this is purely to avoid showing
  // controls that would just 403.
  const isOwnTransfer = (t: CashTransfer) =>
    (t.from_type === "volunteer" && t.from_volunteer_id === selfUserId) ||
    (t.to_type === "volunteer" && t.to_volunteer_id === selfUserId);

  const sum = (pred: (t: CashTransfer) => boolean) =>
    transfers.filter(pred).reduce((s, t) => s + Number(t.amount), 0);

  const receivedToKupaTotal = sum((t) => t.to_type === "kupa");
  const paidFromKupaTotal = sum((t) => t.from_type === "kupa");
  const kupaTotal = receivedToKupaTotal - paidFromKupaTotal;
  const packagingTotal = sum((t) => t.to_type === "packaging") - sum((t) => t.from_type === "packaging");
  const otherExpenseTotal = sum((t) => t.to_type === "other_expense");

  const supplierPaymentTotal = supplierBalances.reduce((s, sb) => s + sb.owed, 0);
  const supplierPaidTotal = supplierBalances.reduce((s, sb) => s + sb.paid, 0);
  const supplierAutoDeductionTotal = supplierBalances.reduce((s, sb) => s + sb.autoDeduction, 0);
  const supplierManualDeductionTotal = supplierBalances.reduce((s, sb) => s + sb.manualDeduction, 0);
  const supplierBalanceTotal = supplierBalances.reduce((s, sb) => s + sb.balance, 0);
  const receivedFromCustomersTotal = sum((t) => t.from_type === "customers");
  const ordersBalanceTotal = ordersTotal - receivedFromCustomersTotal;
  const volunteerBalanceTotal = sum((t) => t.to_type === "volunteer") - sum((t) => t.from_type === "volunteer");
  const balanceClass = (v: number) => (v <= 0 ? "text-green-800" : "text-red-700");

  type VolunteerSummary = {
    id: number;
    name: string;
    // What the distribution report (getVolunteerAssignments) says this
    // volunteer should collect across their assigned pickup points/home
    // deliveries this round — compared against receivedFromCustomers below.
    // Only ever populated when a single round is selected (see viewDate
    // gating around expectedByVolunteer in bookkeeping/page.tsx).
    expectedFromDistribution: number;
    receivedFromCustomers: number;
    receivedFromKupa: number;
    refundToCustomers: number;
    toKupa: number;
    // Full received (all sources) minus full paid (all destinations) — kept
    // accurate even for the rare source/destination not broken into its own
    // column above (e.g. a transfer from/to a supplier).
    receivedTotal: number;
    paidTotal: number;
  };
  const volunteerSummaries = new Map<number, VolunteerSummary>();
  const getVolunteerSummary = (id: number, name: string) => {
    if (!volunteerSummaries.has(id)) {
      volunteerSummaries.set(id, {
        id,
        name,
        expectedFromDistribution: 0,
        receivedFromCustomers: 0,
        receivedFromKupa: 0,
        refundToCustomers: 0,
        toKupa: 0,
        receivedTotal: 0,
        paidTotal: 0,
      });
    }
    return volunteerSummaries.get(id)!;
  };
  for (const t of transfers) {
    const amount = Number(t.amount);
    if (t.to_type === "volunteer" && t.to_volunteer_id) {
      const s = getVolunteerSummary(t.to_volunteer_id, t.to_volunteer_name || "");
      s.receivedTotal += amount;
      if (t.from_type === "kupa") s.receivedFromKupa += amount;
      if (t.from_type === "customers") s.receivedFromCustomers += amount;
    }
    if (t.from_type === "volunteer" && t.from_volunteer_id) {
      const s = getVolunteerSummary(t.from_volunteer_id, t.from_volunteer_name || "");
      s.paidTotal += amount;
      if (t.to_type === "kupa") s.toKupa += amount;
      if (t.to_type === "customers") s.refundToCustomers += amount;
    }
  }
  // Also surfaces a volunteer who's expected to collect money this round but
  // hasn't had any transfer recorded for them yet (they'd otherwise be
  // invisible in this table, since it only sees cash_transfers).
  for (const e of expectedByVolunteer) {
    getVolunteerSummary(e.id, e.name).expectedFromDistribution = e.amount;
  }
  const volunteerRows = Array.from(volunteerSummaries.values()).sort((a, b) => a.name.localeCompare(b.name, "he"));

  // "אביב (ספק)" is paid outside cash_transfers entirely, so its owed amount
  // never shows up as a "paid to supplier" transfer — the collections check
  // below adds it back by name so it doesn't look like a permanent
  // discrepancy.
  const AVIV_SUPPLIER_NAME = "אביב (ספק)";

  // Two sanity checks over this round's cash_transfers, run entirely from
  // data already on the page (no extra request):
  // 1. The physically-counted cash in הקופה should equal last round's count
  //    plus whatever moved through קופה this round per the ledger — if it
  //    doesn't, either the count is off or some cash movement went unrecorded.
  // 2. What was actually collected from customers should equal: what actually
  //    got transferred to suppliers, plus the packaging deduction withheld
  //    from suppliers on their behalf, plus manual (non-packaging) deductions
  //    withheld the same way, plus whatever is owed to אביב (ספק) — money
  //    that structurally can never appear as a "paid to supplier" transfer.
  //    A non-zero difference means some collected cash hasn't been paid out
  //    yet (or was paid out without a matching cash_transfers row).
  function runIntegrityCheck() {
    const results: { label: string; ok: boolean; detail: string }[] = [];

    // "כל הסבבים": no single round's physical קופה count or per-round
    // collections to check against, so instead verify the running balance
    // sheet — everything the org currently holds or is still owed (an
    // asset) should match everything it still owes out (a liability).
    // "חוב של X" (X owes it) is split from "חוב ל-X" (we owe X) by the sign
    // of each balance: a positive supplier balance (owed > paid) is money
    // WE still owe THEM (a liability); a negative one means they were
    // overpaid and owe it back (an asset). A positive volunteer balance
    // (received > paid) is cash they're still holding, owed back to the
    // org (an asset); a negative one is money the org still owes them (a
    // liability).
    if (!viewDate) {
      const supplierPayableTotal = supplierBalances.reduce((s, sb) => s + Math.max(sb.balance, 0), 0);
      const supplierReceivableTotal = supplierBalances.reduce((s, sb) => s + Math.max(-sb.balance, 0), 0);
      const volunteerReceivableTotal = volunteerRows.reduce(
        (s, v) => s + Math.max(v.receivedTotal - v.paidTotal, 0),
        0
      );
      const volunteerPayableTotal = volunteerRows.reduce(
        (s, v) => s + Math.max(v.paidTotal - v.receivedTotal, 0),
        0
      );
      const owedToUsTotal = supplierReceivableTotal + volunteerReceivableTotal;
      const owedByUsTotal = supplierPayableTotal + volunteerPayableTotal;
      const assetsTotal = kupaTotal + owedToUsTotal + packagingTotal;
      const diff = assetsTotal - owedByUsTotal;
      const ok = Math.abs(diff) < 0.01;
      results.push({
        label: "מאזן כללי — כל הסבבים",
        ok,
        detail: ok
          ? `תקין: קופה ${formatPrice(kupaTotal)} + חובות ספקים/מתנדבים כלפינו ${formatPrice(owedToUsTotal)} + אריזות ${formatPrice(packagingTotal)} = חובותינו לספקים/מתנדבים ${formatPrice(owedByUsTotal)}`
          : `אי-התאמה של ${formatPrice(diff)}: קופה ${formatPrice(kupaTotal)} + חובות ספקים/מתנדבים כלפינו ${formatPrice(owedToUsTotal)} + אריזות ${formatPrice(packagingTotal)} = ${formatPrice(assetsTotal)}, לעומת חובותינו לספקים/מתנדבים ${formatPrice(owedByUsTotal)}`,
      });
      setCheckResults(results);
      return;
    }

    if (actualKupaAmount !== null) {
      if (previousActualKupaAmount === null) {
        results.push({
          label: "התאמת קופה מול הסבב הקודם",
          ok: false,
          detail: "לא ניתן לבדוק — לא נרשם מזומן בפועל לסבב הקודם",
        });
      } else {
        const expected = previousActualKupaAmount + kupaTotal;
        const diff = actualKupaAmount - expected;
        const ok = Math.abs(diff) < 0.01;
        results.push({
          label: "התאמת קופה מול הסבב הקודם",
          ok,
          detail: ok
            ? `תקין: ${formatPrice(actualKupaAmount)} = ${formatPrice(previousActualKupaAmount)} (קודם) + ${formatPrice(kupaTotal)} (הפרש בסבב)`
            : `אי-התאמה של ${formatPrice(diff)}: בפועל בקופה ${formatPrice(actualKupaAmount)}, צפוי ${formatPrice(expected)} (${formatPrice(previousActualKupaAmount)} קודם + ${formatPrice(kupaTotal)} הפרש בסבב)`,
        });
      }
    }

    const avivOwed = supplierBalances.find((sb) => sb.supplier_name === AVIV_SUPPLIER_NAME)?.owed ?? 0;
    const expectedFromCollections =
      supplierPaidTotal + supplierAutoDeductionTotal + supplierManualDeductionTotal + avivOwed;
    const collectionsDiff = receivedFromCustomersTotal - expectedFromCollections;
    const collectionsOk = Math.abs(collectionsDiff) < 0.01;
    results.push({
      label: "התאמת גבייה מול תשלומים לספקים",
      ok: collectionsOk,
      detail: collectionsOk
        ? `תקין: התקבל ממזמינים ${formatPrice(receivedFromCustomersTotal)} = הועבר לספקים ${formatPrice(supplierPaidTotal)} + קיזוז אריזות ${formatPrice(supplierAutoDeductionTotal)} + קיזוזים נוספים ${formatPrice(supplierManualDeductionTotal)} + חייבים ל${AVIV_SUPPLIER_NAME} ${formatPrice(avivOwed)}`
        : `אי-התאמה של ${formatPrice(collectionsDiff)}: התקבל ממזמינים ${formatPrice(receivedFromCustomersTotal)}, לעומת הועבר לספקים ${formatPrice(supplierPaidTotal)} + קיזוז אריזות ${formatPrice(supplierAutoDeductionTotal)} + קיזוזים נוספים ${formatPrice(supplierManualDeductionTotal)} + חייבים ל${AVIV_SUPPLIER_NAME} ${formatPrice(avivOwed)} = ${formatPrice(expectedFromCollections)}`,
    });

    setCheckResults(results);
  }

  return (
    <main>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h1 className="text-2xl font-bold">
          הנהלת חשבונות — {viewDate ? dateLabel(viewDate) : "כל הסבבים"}
        </h1>
        <div className="flex items-center gap-2">
          <RoundDateSelect
            value={viewDate ?? "all"}
            basePath="/woadmin/bookkeeping"
            options={[
              { value: "all", label: "כל הסבבים" },
              ...dates.map((d) => ({
                value: dateKey(d.delivery_date),
                label: roundDateLabel(dateKey(d.delivery_date), d.round_slug),
              })),
            ]}
          />
          {isAdmin && (
            <button
              onClick={() => { setShowEmailPanel((v) => !v); setEmailMsg(""); }}
              disabled={!viewDate}
              title={viewDate ? undefined : "יש לבחור סבב ספציפי כדי לשלוח דו\"ח"}
              className="border border-stone-300 rounded-lg px-3 py-1.5 text-sm hover:bg-stone-100 disabled:opacity-50"
            >
              שליחת דו&quot;ח במייל
            </button>
          )}
        </div>
      </div>

      {isAdmin && showEmailPanel && viewDate && (
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 mb-6">
          <p className="text-sm font-medium mb-2">שליחת דו&quot;ח למנהלים:</p>
          <div className="flex flex-wrap gap-3 mb-3">
            {admins.map((a) => (
              <label key={a.id} className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={recipientIds.includes(a.id)}
                  onChange={() => toggleRecipient(a.id)}
                />
                {a.name} ({a.email})
              </label>
            ))}
            {!admins.length && <p className="text-sm text-stone-400">אין מנהלים עם כתובת מייל מוגדרת</p>}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={sendReport}
              disabled={emailBusy || !recipientIds.length}
              className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
            >
              {emailBusy ? "שולח..." : "שליחה"}
            </button>
            <button onClick={() => setShowEmailPanel(false)} className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm">
              ביטול
            </button>
            {emailMsg && <span className="text-xs text-stone-600">{emailMsg}</span>}
          </div>
        </div>
      )}

      {isAdmin && (
        <div className="bg-white rounded-xl border border-stone-200 p-4 mb-6 flex flex-wrap items-center gap-2">
          {viewDate && (
            <>
              <span className="text-xs text-stone-500 inline-flex items-center gap-1">
                מילוי אוטומטי לפי סבב
                <button
                  type="button"
                  onClick={() =>
                    alert(
                      "מילוי אוטומטי יוצר עבור הסבב הנבחר את ההעברות הבאות:\n\n1. מהקופה אל הספקים (נטו קיזוזים)\n2. מאריזות אל מזמינים (סה״כ קיזוז אריזות אוטומטי)"
                    )
                  }
                  title="מה הפעולה הזו עושה?"
                  className="w-4 h-4 rounded-full border border-stone-400 text-stone-500 text-[10px] leading-none flex items-center justify-center hover:bg-stone-100"
                >
                  ?
                </button>
              </span>
              <button
                onClick={runAutoFill}
                disabled={autoFillBusy}
                className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
              >
                {autoFillBusy ? "ממלא..." : "מילוי אוטומטי"}
              </button>
            </>
          )}
          <button
            onClick={runIntegrityCheck}
            className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm hover:bg-stone-100"
          >
            בדיקת תקינות
          </button>
        </div>
      )}

      {isAdmin && checkResults && (
        <div className="rounded-xl border border-stone-200 p-4 mb-6 space-y-2">
          {checkResults.map((r) => (
            <p key={r.label} className={r.ok ? "text-green-800" : "text-red-700 font-medium"}>
              {r.ok ? "✓" : "✗"} {r.label}: {r.detail}
            </p>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 mb-6">
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">הזמנות</p>
          <p className="text-lg font-bold">{formatPrice(ordersTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">יתרה הזמנות</p>
          <p className={`text-lg font-bold ${balanceClass(ordersBalanceTotal)}`}>{formatPrice(ordersBalanceTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">התקבל מהמזמינים</p>
          <p className="text-lg font-bold">{formatPrice(receivedFromCustomersTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">תשלום לספקים</p>
          <p className="text-lg font-bold">{formatPrice(supplierPaymentTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">יתרה ספקים</p>
          <p className={`text-lg font-bold ${balanceClass(supplierBalanceTotal)}`}>{formatPrice(supplierBalanceTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">יתרה מתנדבים</p>
          <p className={`text-lg font-bold ${balanceClass(volunteerBalanceTotal)}`}>{formatPrice(volunteerBalanceTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">קיזוז אריזות</p>
          <p className="text-lg font-bold">{formatPrice(supplierAutoDeductionTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">קיזוזים אחרים</p>
          <p className="text-lg font-bold">{formatPrice(supplierManualDeductionTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">אריזות</p>
          <p className="text-lg font-bold">{formatPrice(packagingTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">הוצאות שונות</p>
          <p className="text-lg font-bold">{formatPrice(otherExpenseTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">הועבר לקופה</p>
          <p className="text-lg font-bold">{formatPrice(receivedToKupaTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">שולם מהקופה</p>
          <p className="text-lg font-bold">{formatPrice(paidFromKupaTotal)}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500">מאזן קופה</p>
          <p className="text-lg font-bold">{formatPrice(kupaTotal)}</p>
        </div>
        {viewDate && (
          <div className="bg-white rounded-xl border border-stone-200 p-4">
            <p className="text-xs text-stone-500">מזומן בפועל בקופה</p>
            {/* Keyed by round: without this, switching rounds via RoundDateSelect's
                client-side navigation reuses the same component instance, so its
                useState initializer never re-runs and it keeps showing whichever
                amount was typed for the previously-selected round. */}
            <KupaCashCountInput key={viewDate} deliveryDate={viewDate} amount={actualKupaAmount ?? 0} isAdmin={isAdmin} />
          </div>
        )}
      </div>

      <section className="mb-8">
        <h2 className="text-xl font-bold mb-3 border-b-2 border-green-700 pb-1">סיכום לפי מתנדב/ת</h2>
        <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-right">
              <tr>
                <th className="p-3">מתנדב/ת</th>
                {viewDate && <th className="p-3">צפוי לגבות (דו&quot;ח חלוקה)</th>}
                <th className="p-3">קיבל מהמזמינים</th>
                <th className="p-3">קיבל מהקופה</th>
                <th className="p-3">החזר למזמינים</th>
                <th className="p-3">הועבר לקופה</th>
                <th className="p-3">יתרה</th>
              </tr>
            </thead>
            <tbody>
              {volunteerRows.map((v) => {
                const balance = v.receivedTotal - v.paidTotal;
                const collectionMismatch = viewDate && Math.abs(v.expectedFromDistribution - v.receivedFromCustomers) > 0.01;
                return (
                  <tr key={v.id} className="border-t border-stone-100">
                    <td className="p-3 font-medium">{v.name}</td>
                    {viewDate && (
                      <td className={`p-3 whitespace-nowrap ${collectionMismatch ? "text-red-700 font-medium" : ""}`}>
                        {formatPrice(v.expectedFromDistribution)}
                      </td>
                    )}
                    <td className="p-3 whitespace-nowrap">{formatPrice(v.receivedFromCustomers)}</td>
                    <td className="p-3 whitespace-nowrap">{formatPrice(v.receivedFromKupa)}</td>
                    <td className="p-3 whitespace-nowrap">{formatPrice(v.refundToCustomers)}</td>
                    <td className="p-3 whitespace-nowrap">{formatPrice(v.toKupa)}</td>
                    <td className={`p-3 font-medium whitespace-nowrap ${balance >= 0 ? "text-green-800" : "text-red-700"}`}>
                      {formatPrice(balance)}
                    </td>
                  </tr>
                );
              })}
              {!volunteerRows.length && (
                <tr>
                  <td colSpan={viewDate ? 7 : 6} className="p-6 text-center text-stone-400">אין עדיין נתונים</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-bold mb-3 border-b-2 border-green-700 pb-1">סיכום לפי ספק</h2>
        <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-right">
              <tr>
                <th className="p-3">ספק</th>
                <th className="p-3">חייבים</th>
                <th className="p-3">שולם</th>
                <th className="p-3">יתרה לתשלום</th>
                <th className="p-3">מי שילם</th>
              </tr>
            </thead>
            <tbody>
              {supplierBalances.map((sb) => (
                <tr key={sb.supplier_name} className="border-t border-stone-100">
                  <td className="p-3 font-medium">{sb.supplier_name}</td>
                  <td className="p-3 whitespace-nowrap">{formatPrice(sb.owed)}</td>
                  <td className="p-3 whitespace-nowrap">{formatPrice(sb.paid)}</td>
                  <td className={`p-3 font-medium whitespace-nowrap ${sb.balance <= 0 ? "text-green-800" : "text-red-700"}`}>
                    {formatPrice(sb.balance)}
                  </td>
                  <td className="p-3">
                    {sb.payments.length ? (
                      <details>
                        <summary className="cursor-pointer text-green-700">{sb.payments.length} תשלומים</summary>
                        <ul className="mt-1 text-xs text-stone-500 space-y-0.5">
                          {sb.payments.map((p, i) => (
                            <li key={i}>
                              {p.payer_label} — {formatPrice(p.amount)} — {dateLabel(p.delivery_date)}
                              {p.notes && ` — ${p.notes}`}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : (
                      <span className="text-stone-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {!supplierBalances.length && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-stone-400">אין עדיין נתונים</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {viewDate ? (
        <section>
          <div className="flex items-center justify-between mb-3 border-b-2 border-green-700 pb-1">
            <h2 className="text-xl font-bold">העברות כספים</h2>
            <div className="flex gap-2">
              <a
                href="/api/admin/cash-transfers/export"
                className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm hover:bg-stone-100"
              >
                ייצוא ל-CSV
              </a>
              <button
                onClick={() => { setAdding(true); setEditingId(null); }}
                disabled={!dates.length}
                className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
              >
                + העברה חדשה
              </button>
            </div>
          </div>

          {adding && (
            <div className="mb-4">
              <TransferForm
                dates={dates}
                volunteers={volunteers}
                suppliers={suppliers}
                defaultDate={viewDate ?? undefined}
                isAdmin={isAdmin}
                selfUserId={selfUserId}
                onDone={done}
              />
            </div>
          )}

          <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-right">
                <tr>
                  <th className="p-3">תאריך</th>
                  <th className="p-3">מקור</th>
                  <th className="p-3">יעד</th>
                  <th className="p-3">סכום</th>
                  <th className="p-3">הערות</th>
                  <th className="p-3"></th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((t) =>
                  editingId === t.id ? (
                    <tr key={t.id}>
                      <td colSpan={6} className="p-3">
                        <TransferForm
                          dates={dates}
                          volunteers={volunteers}
                          suppliers={suppliers}
                          initial={t}
                          isAdmin={isAdmin}
                          selfUserId={selfUserId}
                          onDone={done}
                        />
                      </td>
                    </tr>
                  ) : (
                    <tr key={t.id} className="border-t border-stone-100">
                      <td className="p-3 whitespace-nowrap">{dateLabel(t.delivery_date)}</td>
                      <td className="p-3 font-medium">
                        {cashTransferSideLabel(t.from_type, t.from_volunteer_name, t.from_supplier_name)}
                      </td>
                      <td className="p-3 font-medium">
                        {cashTransferSideLabel(t.to_type, t.to_volunteer_name, t.to_supplier_name)}
                      </td>
                      <td className="p-3 whitespace-nowrap">{formatPrice(Number(t.amount))}</td>
                      <td className="p-3 text-stone-500">
                        {t.notes}
                        {t.is_auto_filled && (
                          <span className="mr-2 inline-block bg-stone-100 text-stone-500 rounded px-1.5 py-0.5 text-xs">
                            אוטומטי
                          </span>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {(isAdmin || isOwnTransfer(t)) && (
                          <>
                            <button
                              onClick={() => { setEditingId(t.id); setAdding(false); }}
                              className="text-green-700 hover:underline ml-3"
                            >
                              עריכה
                            </button>
                            <button onClick={() => remove(t.id)} className="text-red-600 hover:underline">
                              מחיקה
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  )
                )}
                {!transfers.length && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-stone-400">אין עדיין רשומות</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section>
          <h2 className="text-xl font-bold mb-3 border-b-2 border-green-700 pb-1">סיכום לפי סבב</h2>
          <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-right">
                <tr>
                  <th className="p-3">סבב</th>
                  <th className="p-3">הזמנות</th>
                  <th className="p-3">יתרה הזמנות</th>
                  <th className="p-3">תשלום לספקים</th>
                  <th className="p-3">יתרה ספקים</th>
                  <th className="p-3">יתרה מתנדבים</th>
                  <th className="p-3">קיזוז אריזות</th>
                  <th className="p-3">קיזוזים נוספים</th>
                  <th className="p-3">אריזות</th>
                  <th className="p-3">הוצאות שונות</th>
                  <th className="p-3">הועבר לקופה</th>
                </tr>
              </thead>
              <tbody>
                {roundSummaries.map((r) => {
                  const tdBalanceClass = (v: number) => `p-3 font-medium whitespace-nowrap ${balanceClass(v)}`;
                  return (
                    <tr key={r.deliveryDate} className="border-t border-stone-100">
                      <td className="p-3 font-medium whitespace-nowrap">
                        <a href={`/woadmin/bookkeeping?date=${r.deliveryDate}`} className="text-green-700 hover:underline">
                          {roundDateLabel(r.deliveryDate, r.roundSlug)}
                        </a>
                      </td>
                      <td className="p-3 whitespace-nowrap">{formatPrice(r.ordersTotal)}</td>
                      <td className={tdBalanceClass(r.ordersBalance)}>{formatPrice(r.ordersBalance)}</td>
                      <td className="p-3 whitespace-nowrap">{formatPrice(r.supplierPaymentTotal)}</td>
                      <td className={tdBalanceClass(r.supplierBalance)}>{formatPrice(r.supplierBalance)}</td>
                      <td className={tdBalanceClass(r.volunteerBalance)}>{formatPrice(r.volunteerBalance)}</td>
                      <td className="p-3 whitespace-nowrap">{formatPrice(r.packagingDeductionTotal)}</td>
                      <td className="p-3 whitespace-nowrap">{formatPrice(r.otherDeductionsTotal)}</td>
                      <td className="p-3 whitespace-nowrap">{formatPrice(r.roundPackagingTotal)}</td>
                      <td className="p-3 whitespace-nowrap">{formatPrice(r.roundOtherExpenseTotal)}</td>
                      <td className="p-3 whitespace-nowrap">{formatPrice(r.roundKupaTotal)}</td>
                    </tr>
                  );
                })}
                {!roundSummaries.length && (
                  <tr>
                    <td colSpan={11} className="p-6 text-center text-stone-400">אין עדיין נתונים</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
