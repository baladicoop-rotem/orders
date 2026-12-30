"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, btnPrimary, btnSecondary, card, inputCls, labelCls } from "./ui";

export type UserRow = {
  id: number;
  name: string;
  phone: string;
  email: string;
  login_method: "google" | "email_code";
  is_active: boolean;
};

const EMPTY = { name: "", phone: "", email: "", login_method: "google" as const, is_active: true };

function UserForm({ initial, onDone }: { initial?: UserRow; onDone: () => void }) {
  const [v, setV] = useState<Omit<UserRow, "id">>(initial ? { ...initial } : EMPTY);
  const [error, setError] = useState("");

  async function save() {
    setError("");
    try {
      if (initial) await api("PATCH", `/api/admin/users/${initial.id}`, v);
      else await api("POST", "/api/admin/users", v);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    }
  }

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 grid gap-2 sm:grid-cols-4">
      <div>
        <label className={labelCls}>שם</label>
        <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>מייל (לכניסה)</label>
        <input dir="ltr" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>טלפון</label>
        <input dir="ltr" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>דרך כניסה עיקרית</label>
        <select
          value={v.login_method}
          onChange={(e) => setV({ ...v, login_method: e.target.value as UserRow["login_method"] })}
          className={inputCls}
        >
          <option value="google">Google</option>
          <option value="email_code">קוד במייל</option>
        </select>
      </div>
      <div className="sm:col-span-4 flex gap-2 items-center">
        <button onClick={save} className={btnPrimary}>
          שמירה
        </button>
        <button onClick={onDone} className={btnSecondary}>
          ביטול
        </button>
        {error && <span className="text-red-700 text-sm">{error}</span>}
      </div>
    </div>
  );
}

export default function UsersManager({ users }: { users: UserRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [error, setError] = useState("");
  const done = () => {
    setEditing(null);
    router.refresh();
  };

  return (
    <main className="max-w-3xl space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">מנהלים</h1>
        <button onClick={() => setEditing("new")} className={btnPrimary}>
          + מנהל/ת
        </button>
      </div>
      <p className="text-sm text-stone-500">
        למנהלים גישה מלאה לממשק הניהול. אפשר להיכנס עם Google או עם קוד שנשלח למייל. תורנים אינם מנהלים: הם נכנסים דרך
        &quot;החשבון שלי&quot;, וההרשאות שלהם פעילות רק בשבוע התורנות.
      </p>
      {error && <p className="text-red-700 text-sm">{error}</p>}
      {editing === "new" && <UserForm onDone={done} />}
      {users.map((u) =>
        editing === u.id ? (
          <UserForm key={u.id} initial={u} onDone={done} />
        ) : (
          <div key={u.id} className={`${card} flex items-center justify-between gap-2 ${u.is_active ? "" : "opacity-50"}`}>
            <div>
              <span className="font-bold">{u.name}</span>
              <span className="text-sm text-stone-500 mr-2" dir="ltr">
                {u.email}
              </span>
              <span className="text-xs text-stone-500 mr-2">{u.login_method === "google" ? "Google" : "קוד במייל"}</span>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setEditing(u.id)} className={btnSecondary}>
                עריכה
              </button>
              <button
                onClick={async () => {
                  setError("");
                  try {
                    await api("PATCH", `/api/admin/users/${u.id}`, { is_active: !u.is_active });
                    router.refresh();
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "שגיאה");
                  }
                }}
                className={btnSecondary}
              >
                {u.is_active ? "השבתה" : "הפעלה"}
              </button>
            </div>
          </div>
        ),
      )}
    </main>
  );
}
