"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const input =
  "w-full border border-olive-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-olive-600 bg-white";

export default function AccountLogin() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/account/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, ...body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "שגיאה");
      return data;
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function requestCode(e?: React.FormEvent, resend = false) {
    e?.preventDefault();
    const data = await post({ resend });
    if (data?.sent) setSentTo(data.maskedEmail);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const data = await post({ code });
    if (data?.ok) router.refresh();
  }

  if (!sentTo) {
    return (
      <form onSubmit={requestCode} className="bg-parchment-light rounded-xl border border-olive-200 p-4 space-y-3">
        <label className="block text-sm">טלפון או אימייל</label>
        <input
          required
          dir="ltr"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          className={input}
          autoComplete="username"
        />
        {error && <p className="text-fig-700 text-sm">{error}</p>}
        <button
          disabled={busy}
          className="w-full bg-olive-700 hover:bg-olive-800 text-parchment-light rounded-lg py-2.5 font-bold disabled:opacity-50"
        >
          {busy ? "שולח..." : "שליחת קוד למייל"}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="bg-parchment-light rounded-xl border border-olive-200 p-4 space-y-3">
      <p className="text-sm">
        שלחנו קוד בן 6 ספרות לכתובת <span dir="ltr">{sentTo}</span>.
      </p>
      <input
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        dir="ltr"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        className={`${input} text-center text-2xl tracking-[0.5em]`}
        placeholder="______"
      />
      {error && <p className="text-fig-700 text-sm">{error}</p>}
      <button
        disabled={busy}
        className="w-full bg-olive-700 hover:bg-olive-800 text-parchment-light rounded-lg py-2.5 font-bold disabled:opacity-50"
      >
        {busy ? "בודק..." : "כניסה"}
      </button>
      <div className="flex justify-between text-sm">
        <button type="button" onClick={() => requestCode(undefined, true)} className="text-olive-700 underline">
          שליחת קוד חדש
        </button>
        <button
          type="button"
          onClick={() => {
            setSentTo("");
            setCode("");
            setError("");
          }}
          className="text-olive-700 underline"
        >
          טלפון או מייל אחר
        </button>
      </div>
    </form>
  );
}
