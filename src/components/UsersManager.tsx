"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { User } from "@/lib/types";

const input = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm w-full";

function UserForm({ initial, onDone }: { initial?: User; onDone: () => void }) {
  const [name, setName] = useState(initial?.name || "");
  const [phone, setPhone] = useState(initial?.phone || "");
  const [email, setEmail] = useState(initial?.email || "");
  const [isAdmin, setIsAdmin] = useState(initial?.is_admin ?? false);
  const [isVolunteer, setIsVolunteer] = useState(initial?.is_volunteer ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!name.trim() || !email.trim()) return;
    setBusy(true);
    setError("");
    const res = await fetch(initial ? `/api/admin/users/${initial.id}` : "/api/admin/users", {
      method: initial ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        is_admin: isAdmin,
        is_volunteer: isVolunteer,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error || "שגיאה בשמירה");
      return;
    }
    onDone();
  }

  return (
    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <div>
        <label className="text-xs text-stone-500">שם</label>
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </div>
      <div>
        <label className="text-xs text-stone-500">טלפון</label>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} className={input} />
      </div>
      <div>
        <label className="text-xs text-stone-500">אימייל (Google, לצורך התחברות) *</label>
        <input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)} />
        מנהל/ת (הרשאה מלאה)
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isVolunteer} onChange={(e) => setIsVolunteer(e.target.checked)} />
        מתנדב/ת (מופיע/ה לשיבוץ, קריאה בלבד + הנהלת חשבונות)
      </label>
      <div className="flex gap-2 items-end">
        <button
          onClick={save}
          disabled={busy}
          className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
        >
          {busy ? "שומר..." : "שמירה"}
        </button>
        <button onClick={onDone} className="border border-stone-300 rounded-lg px-4 py-1.5 text-sm">
          ביטול
        </button>
      </div>
      {error && <p className="text-xs text-red-600 sm:col-span-2 lg:col-span-3">{error}</p>}
    </div>
  );
}

export default function UsersManager({ users }: { users: User[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [showInactive, setShowInactive] = useState(false);

  const visibleUsers = showInactive ? users : users.filter((u) => u.is_active);

  const done = () => {
    setEditing(null);
    setAdding(false);
    router.refresh();
  };

  async function toggleActive(u: User) {
    await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !u.is_active }),
    });
    router.refresh();
  }

  async function remove(u: User) {
    if (!confirm(`למחוק את ${u.name}? הפעולה תשלול ממנו/ה גישה למערכת.`)) return;
    await fetch(`/api/admin/users/${u.id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <main>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h1 className="text-2xl font-bold">ניהול משתמשים</h1>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-stone-600">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            הצג גם לא פעילים
          </label>
          <button
            onClick={() => { setAdding(true); setEditing(null); }}
            className="bg-green-700 text-white rounded-lg px-4 py-1.5 text-sm"
          >
            + משתמש/ת חדש/ה
          </button>
        </div>
      </div>

      {adding && (
        <div className="mb-4">
          <UserForm onDone={done} />
        </div>
      )}

      <ul className="space-y-2">
        {visibleUsers.map((u) =>
          editing === u.id ? (
            <li key={u.id}>
              <UserForm initial={u} onDone={done} />
            </li>
          ) : (
            <li
              key={u.id}
              className={`bg-white border border-stone-200 rounded-lg px-3 py-2 flex items-center gap-3 text-sm flex-wrap ${
                !u.is_active ? "opacity-50" : ""
              }`}
            >
              <span className="flex-1 font-medium min-w-[100px]">{u.name}</span>
              {u.phone && <span className="text-stone-500" dir="ltr">{u.phone}</span>}
              <span className="text-stone-500" dir="ltr">{u.email}</span>
              {u.is_admin && (
                <span className="rounded-full px-2 py-0.5 text-xs bg-purple-100 text-purple-800">מנהל/ת</span>
              )}
              {u.is_volunteer && (
                <span className="rounded-full px-2 py-0.5 text-xs bg-blue-100 text-blue-800">מתנדב/ת</span>
              )}
              <button
                onClick={() => toggleActive(u)}
                className={`rounded-full px-2 py-0.5 text-xs ${
                  u.is_active ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-500"
                }`}
              >
                {u.is_active ? "פעיל/ה" : "לא פעיל/ה"}
              </button>
              <button
                onClick={() => { setEditing(u.id); setAdding(false); }}
                className="text-green-700 hover:underline"
              >
                עריכה
              </button>
              <button onClick={() => remove(u)} className="text-red-600 hover:underline">
                מחיקה
              </button>
            </li>
          )
        )}
        {!visibleUsers.length && (
          <p className="text-stone-400">
            {users.length ? "אין משתמשים פעילים להצגה" : "אין משתמשים עדיין"}
          </p>
        )}
      </ul>
    </main>
  );
}
