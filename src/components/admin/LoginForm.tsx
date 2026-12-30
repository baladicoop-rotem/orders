"use client";

// Admin sign-in: an emailed code, plus Google when it's configured.

import { useState } from "react";
import { signIn } from "next-auth/react";

function errorMessage(error: string | undefined, email: string | undefined): string | null {
  if (!error) return null;
  if (error === "not_found" && email) {
    return `החשבון ${email} אינו מנהל פעיל במערכת. מנהל/ת אחר/ת יכול/ה להוסיף אותו תחת "מנהלים" עם כתובת המייל המדויקת הזו.`;
  }
  if (error === "no_email") return "חשבון ה-Google לא סיפק כתובת מייל. אפשר לנסות חשבון אחר או כניסה עם קוד במייל.";
  if (error === "CredentialsSignin") return "הקוד שגוי או שפג תוקפו.";
  return "אין לך הרשאה לממשק הניהול.";
}

const input = "w-full border border-stone-300 rounded-lg px-3 py-2";

export default function LoginForm({ error: errorParam, email: emailParam, googleEnabled }: { error?: string; email?: string; googleEnabled: boolean }) {
  const message = errorMessage(errorParam, emailParam);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/admin-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) setError(data.error || "שגיאה");
    else setSent(true);
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-stone-200 shadow-sm p-6 w-full max-w-sm space-y-4 text-center">
        <h1 className="text-xl font-bold">כניסת מנהל/ת</h1>
        {message && <p className="text-red-700 text-sm">{message}</p>}
        {googleEnabled && (
          <>
            <button
              onClick={() => signIn("google", { callbackUrl: "/woadmin" })}
              className="w-full bg-green-700 hover:bg-green-800 text-white rounded-lg py-2.5 font-bold"
            >
              כניסה עם Google
            </button>
            <div className="text-stone-400 text-sm">או</div>
          </>
        )}
        {!sent ? (
          <form onSubmit={requestCode} className="space-y-2">
            <input
              type="email"
              required
              dir="ltr"
              placeholder="כתובת מייל"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={input}
            />
            <button disabled={busy} className="w-full border border-stone-300 rounded-lg py-2 hover:bg-stone-50">
              {busy ? "שולח..." : "שליחת קוד למייל"}
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              signIn("email-code", { email, code, callbackUrl: "/woadmin" });
            }}
            className="space-y-2"
          >
            <p className="text-sm text-stone-600">אם הכתובת רשומה כמנהל/ת, נשלח אליה קוד בן 6 ספרות.</p>
            <input
              required
              inputMode="numeric"
              dir="ltr"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className={`${input} text-center text-xl tracking-[0.4em]`}
            />
            <button className="w-full bg-green-700 hover:bg-green-800 text-white rounded-lg py-2 font-bold">כניסה</button>
          </form>
        )}
        {error && <p className="text-red-700 text-sm">{error}</p>}
      </div>
    </main>
  );
}
