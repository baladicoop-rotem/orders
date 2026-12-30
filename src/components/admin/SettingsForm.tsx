"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SETTING_GROUPS } from "@/lib/settingsSpec";
import { WEEKDAYS_HE } from "@/lib/format";
import { api, btnPrimary, btnSecondary, card, inputCls, labelCls } from "./ui";

type Contact = { name: string; phone: string; email: string };

function ContactsEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  let list: Contact[] = [];
  try {
    const v = JSON.parse(value || "[]");
    if (Array.isArray(v)) list = v;
  } catch {}
  const set = (next: Contact[]) => onChange(JSON.stringify(next));
  return (
    <div className="space-y-1">
      {list.map((c, i) => (
        <div key={i} className="flex gap-1">
          {(["name", "phone", "email"] as const).map((k) => (
            <input
              key={k}
              placeholder={k === "name" ? "שם" : k === "phone" ? "טלפון" : "מייל"}
              dir={k === "name" ? undefined : "ltr"}
              value={c[k] || ""}
              onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))}
              className={inputCls}
            />
          ))}
          <button type="button" onClick={() => set(list.filter((_, j) => j !== i))} className="text-red-600 px-2">
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={() => set([...list, { name: "", phone: "", email: "" }])} className={btnSecondary}>
        + איש/אשת קשר
      </button>
    </div>
  );
}

export default function SettingsForm({ initial }: { initial: Record<string, string> }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const set = (k: string, v: string) => setValues({ ...values, [k]: v });

  async function save() {
    setBusy(true);
    setMsg("");
    setError("");
    try {
      await api("POST", "/api/admin/settings", values);
      setMsg("נשמר");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "שגיאה");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">הגדרות כלליות</h1>
      {SETTING_GROUPS.map((g) => (
        <section key={g.title} className={`${card} grid gap-3 sm:grid-cols-2`}>
          <h2 className="font-bold sm:col-span-2">{g.title}</h2>
          {g.fields.map((f) => (
            <div key={f.key} className={f.kind === "textarea" || f.kind === "contacts" || f.kind === "template" ? "sm:col-span-2" : ""}>
              <label className={labelCls}>{f.label}</label>
              {f.kind === "template" ? (
                <textarea rows={7} value={values[f.key] || ""} onChange={(e) => set(f.key, e.target.value)} className={inputCls} />
              ) : f.kind === "textarea" ? (
                <textarea rows={2} value={values[f.key] || ""} onChange={(e) => set(f.key, e.target.value)} className={inputCls} />
              ) : f.kind === "dow" ? (
                <select value={values[f.key] || "0"} onChange={(e) => set(f.key, e.target.value)} className={inputCls}>
                  {WEEKDAYS_HE.map((d, i) => (
                    <option key={i} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              ) : f.kind === "contacts" ? (
                <ContactsEditor value={values[f.key] || "[]"} onChange={(v) => set(f.key, v)} />
              ) : (
                <input
                  type={f.kind === "number" ? "number" : f.kind === "time" ? "time" : "text"}
                  value={values[f.key] || ""}
                  onChange={(e) => set(f.key, e.target.value)}
                  className={inputCls}
                />
              )}
              {f.help && <div className="text-xs text-stone-500 mt-0.5">{f.help}</div>}
            </div>
          ))}
        </section>
      ))}
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={busy} className={btnPrimary}>
          שמירה
        </button>
        {msg && <span className="text-teal-700 text-sm">{msg}</span>}
        {error && <span className="text-red-700 text-sm">{error}</span>}
      </div>
    </main>
  );
}
