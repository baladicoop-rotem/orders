"use client";

// Wallet actions (spec 4.12), shared by the admin wallet page and the duty
// members' phone screen. What's shown depends on who's looking:
// - transporter: "שילמתי" for the week's supplier, prefilled with what's due
// - host: the end-of-distribution count
// - duty member: "קיבלתי את הארנק"; admin: record any handover
// - everyone allowed: a general entry form (stock purchase, money added, repayment...)
import { useState } from "react";
import { useRouter } from "next/navigation";
import { WALLET_ENTRY_LABELS, formatPrice, type WalletEntryType } from "@/lib/format";
import CustomerPicker from "./CustomerPicker";
import { api, btnPrimary, btnSecondary, card, inputCls, labelCls } from "./ui";

export type WalletActionsProps = {
  postUrl: string;
  mode: "admin" | "duty";
  roundId: number | null;
  canPaySupplier: boolean;
  canCount: boolean;
  entryTypes: WalletEntryType[];
  suppliers: { id: number; name: string }[];
  outstanding: { customerId: number; name: string; amount: number }[];
  /** Still to pay the week's supplier for this round (after what's already recorded). */
  supplierDue: number;
  supplierName: string;
  expectedBalance: number;
  /** Duty member: their own customer id, and whether they already hold the wallet. */
  selfName?: string;
  isHolder?: boolean;
  /** Only the supplier payment (embedded in the transporter's supplier screen). */
  payOnly?: boolean;
};

const num = (s: string) => Number(s.replace(",", "."));

export default function WalletActions(p: WalletActionsProps) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(body: Record<string, unknown>, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api<{ diff?: number }>("POST", p.postUrl, { roundId: p.roundId, ...body });
      const extra = typeof res.diff === "number" && res.diff !== 0 ? ` (נרשם פער של ${formatPrice(res.diff)})` : "";
      setMsg({ text: okText + extra, ok: true });
      router.refresh();
      return true;
    } catch (e) {
      setMsg({ text: (e as Error).message, ok: false });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>
      )}
      {p.canPaySupplier && p.roundId && <PaySupplier {...p} busy={busy} send={send} />}
      {p.payOnly ? null : <>
      {p.canCount && <CountForm expected={p.expectedBalance} busy={busy} send={send} />}
      {p.mode === "duty" && !p.isHolder && (
        <div className={card}>
          <button className={btnSecondary} disabled={busy} onClick={() => send({ action: "receive" }, "נרשם שהארנק אצלך")}>
            קיבלתי את הארנק
          </button>
        </div>
      )}
      {p.mode === "admin" && <AdminHandover busy={busy} send={send} />}
      <EntryForm {...p} busy={busy} send={send} />
      </>}
    </div>
  );
}

type Send = (body: Record<string, unknown>, okText: string) => Promise<boolean>;

function PaySupplier({ supplierDue, supplierName, busy, send }: WalletActionsProps & { busy: boolean; send: Send }) {
  const [amount, setAmount] = useState(supplierDue ? String(supplierDue) : "");
  return (
    <div className={`${card} space-y-2`}>
      <h3 className="font-semibold">תשלום ל{supplierName || "ספק השבוע"}</h3>
      {supplierDue > 0 ? (
        <p className="text-sm text-stone-600">לפי ההזמנות: {formatPrice(supplierDue)}. אפשר לשנות אם שילמת סכום אחר.</p>
      ) : (
        <p className="text-sm text-stone-600">התשלום לסבב הזה כבר נרשם. אפשר לרשום תשלום נוסף.</p>
      )}
      <div className="flex gap-2 items-center">
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} w-32`} />
        <button
          className={btnPrimary}
          disabled={busy || !(num(amount) > 0)}
          onClick={async () => {
            if (await send({ type: "supplier_payment", amount: num(amount) }, "התשלום לספק נרשם")) setAmount("");
          }}
        >
          שילמתי
        </button>
      </div>
    </div>
  );
}

function CountForm({ expected, busy, send }: { expected: number; busy: boolean; send: Send }) {
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const diff = counted.trim() === "" ? null : Math.round((num(counted) - expected) * 100) / 100;
  return (
    <div className={`${card} space-y-2`}>
      <h3 className="font-semibold">ספירת הארנק בסוף החלוקה</h3>
      <p className="text-sm text-stone-600">לפי המערכת אמורים להיות בארנק {formatPrice(expected)}.</p>
      <div className="flex gap-2 items-center flex-wrap">
        <input
          inputMode="decimal"
          placeholder="כמה יש בפועל"
          value={counted}
          onChange={(e) => setCounted(e.target.value)}
          className={`${inputCls} w-36`}
        />
        {diff !== null && Number.isFinite(diff) && (
          <span className={`text-sm ${diff === 0 ? "text-green-700" : "text-red-700"}`}>
            {diff === 0 ? "תואם" : `פער: ${formatPrice(diff)}`}
          </span>
        )}
      </div>
      {diff !== null && diff !== 0 && (
        <input placeholder="הערה על הפער (חובה)" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
      )}
      <button
        className={btnPrimary}
        disabled={busy || counted.trim() === "" || !(num(counted) >= 0)}
        onClick={async () => {
          if (await send({ action: "count", counted: num(counted), note }, "הספירה נרשמה")) {
            setCounted("");
            setNote("");
          }
        }}
      >
        שמירת הספירה
      </button>
    </div>
  );
}

function AdminHandover({ busy, send }: { busy: boolean; send: Send }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button className={btnSecondary} onClick={() => setOpen(true)}>
        רישום מי מחזיק/ה את הארנק
      </button>
    );
  }
  return (
    <div className={`${card} space-y-2`}>
      <h3 className="font-semibold">הארנק עבר אל</h3>
      <CustomerPicker
        onPick={async (c) => {
          if (await send({ action: "handover", customerId: c.id }, `נרשם שהארנק אצל ${c.name}`)) setOpen(false);
        }}
      />
      <button className="text-sm text-stone-500 underline" disabled={busy} onClick={() => setOpen(false)}>
        ביטול
      </button>
    </div>
  );
}

function EntryForm(p: WalletActionsProps & { busy: boolean; send: Send }) {
  const types = p.entryTypes.filter((t) => t !== "supplier_payment" || p.mode === "admin");
  const [type, setType] = useState<WalletEntryType>(types[0]);
  const [amount, setAmount] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [customer, setCustomer] = useState<{ id: number; name: string } | null>(null);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  if (!types.length) return null;
  if (!open) {
    return (
      <button className={btnSecondary} onClick={() => setOpen(true)}>
        {p.mode === "admin" ? "+ תנועה בארנק" : "+ תנועה אחרת (קניית מלאי, הוספת כסף, החזר)"}
      </button>
    );
  }
  const needsSupplier = type === "stock_purchase" || (type === "supplier_payment" && p.mode === "admin");
  const needsCustomer = type === "repayment" || (type === "deposit" && p.mode === "admin");
  const repayMax = type === "repayment" && customer ? p.outstanding.find((o) => o.customerId === customer.id)?.amount : undefined;

  async function submit() {
    const ok = await p.send(
      { type, amount: num(amount), supplierId: supplierId ? Number(supplierId) : null, customerId: customer?.id ?? null, note },
      "נרשם",
    );
    if (ok) {
      setAmount("");
      setNote("");
      setCustomer(null);
      setOpen(false);
    }
  }

  return (
    <div className={`${card} space-y-2`}>
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className={labelCls}>סוג</span>
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value as WalletEntryType);
              setCustomer(null);
            }}
            className={inputCls}
          >
            {types.map((t) => (
              <option key={t} value={t}>
                {t === "deposit" && p.mode === "duty" ? `הוספתי כסף משלי לארנק` : WALLET_ENTRY_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className={labelCls}>סכום (₪)</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
        </label>
      </div>
      {needsSupplier && (
        <label className="block space-y-1">
          <span className={labelCls}>ספק{type === "supplier_payment" ? " (ריק = ספק השבוע)" : ""}</span>
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={inputCls}>
            <option value="">{type === "supplier_payment" ? "ספק השבוע" : "— בחירה —"}</option>
            {p.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {needsCustomer && type === "repayment" && (
        <label className="block space-y-1">
          <span className={labelCls}>למי מחזירים</span>
          {p.outstanding.length ? (
            <select
              value={customer?.id ?? ""}
              onChange={(e) => {
                const o = p.outstanding.find((x) => x.customerId === Number(e.target.value));
                setCustomer(o ? { id: o.customerId, name: o.name } : null);
              }}
              className={inputCls}
            >
              <option value="">— בחירה —</option>
              {p.outstanding.map((o) => (
                <option key={o.customerId} value={o.customerId}>
                  {o.name} · הוסיף/ה {formatPrice(o.amount)}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-sm text-stone-500">אין כסף של תורנים שמחכה להחזר.</p>
          )}
          {repayMax !== undefined && <span className="text-xs text-stone-500">עד {formatPrice(repayMax)}</span>}
        </label>
      )}
      {needsCustomer && type === "deposit" && (
        <div className="space-y-1">
          <span className={labelCls}>מי הוסיף/ה את הכסף</span>
          {customer ? (
            <p className="text-sm">
              {customer.name}{" "}
              <button className="text-stone-500 underline" onClick={() => setCustomer(null)}>
                החלפה
              </button>
            </p>
          ) : (
            <CustomerPicker onPick={(c) => setCustomer({ id: c.id, name: c.name })} />
          )}
        </div>
      )}
      {type === "deposit" && (
        <p className="text-xs text-stone-500">
          {p.mode === "duty" ? "הסכום נזקף כזיכוי בחשבון שלך" : "הסכום נזקף כזיכוי בחשבון של מי שהוסיף/ה"}, ומקוזז מההזמנות הבאות אם לא יוחזר.
        </p>
      )}
      <label className="block space-y-1">
        <span className={labelCls}>הערה{type === "expense" ? " (חובה)" : ""}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
      </label>
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={p.busy || !(num(amount) > 0)} onClick={submit}>
          שמירה
        </button>
        <button className={btnSecondary} onClick={() => setOpen(false)}>
          ביטול
        </button>
      </div>
    </div>
  );
}
