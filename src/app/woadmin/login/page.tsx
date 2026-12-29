"use client";

import { signIn } from "next-auth/react";

function errorMessage(error: string | undefined, email: string | undefined): string | null {
  if (!error) return null;
  if (error === "not_found" && email) {
    return `החשבון ${email} לא קיים במערכת. פנה/י למנהל/ת כדי להוסיף אותך תחת "ניהול משתמשים" עם כתובת המייל המדויקת הזו.`;
  }
  if (error === "no_role" && email) {
    return `החשבון ${email} קיים במערכת אך ללא הרשאה (לא מנהל/ת ולא מתנדב/ת). פנה/י למנהל/ת כדי להוסיף הרשאה.`;
  }
  if (error === "no_email") {
    return "חשבון ה-Google לא סיפק כתובת מייל. נסה/י חשבון Google אחר.";
  }
  return "אין לך הרשאה למערכת. פנה/י למנהל/ת כדי להוסיף אותך.";
}

export default function AdminLoginPage({
  searchParams,
}: {
  searchParams: { error?: string; email?: string };
}) {
  const message = errorMessage(searchParams.error, searchParams.email);
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-stone-200 shadow-sm p-6 w-full max-w-sm space-y-4 text-center">
        <h1 className="text-xl font-bold">כניסת מנהל/ת</h1>
        {message && <p className="text-red-700 text-sm">{message}</p>}
        <button
          onClick={() => signIn("google", { callbackUrl: "/woadmin" })}
          className="w-full bg-green-700 hover:bg-green-800 text-white rounded-lg py-2.5 font-bold"
        >
          כניסה עם Google
        </button>
      </div>
    </main>
  );
}
