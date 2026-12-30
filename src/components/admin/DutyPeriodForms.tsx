"use client";

// Create a duty period, and publish / unpublish one.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, btnPrimary, btnSecondary, card, inputCls, labelCls } from "./ui";

export function CreatePeriodForm({ initial }: { initial: { name: string; startsOn: string; weeks: number } }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [startsOn, setStartsOn] = useState(initial.startsOn);
  const [weeks, setWeeks] = useState(String(initial.weeks));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className={`${card} space-y-2 max-w-xl`}>
      <h2 className="font-semibold">סידור חדש</h2>
      <p className="text-sm text-stone-500">
        לכל שבוע נוצר סבב (טיוטה, אם עוד אין) עם ספק לסירוגין, ושתי משבצות: מוביל/ה ומארח/ת. את הספק של שבוע מסוים אפשר לשנות במסך הסבב.
      </p>
      <div className="grid grid-cols-3 gap-2">
        <label className="space-y-1">
          <span className={labelCls}>שם</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </label>
        <label className="space-y-1">
          <span className={labelCls}>איסוף ראשון</span>
          <input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className={inputCls} />
        </label>
        <label className="space-y-1">
          <span className={labelCls}>שבועות</span>
          <input inputMode="numeric" value={weeks} onChange={(e) => setWeeks(e.target.value)} className={inputCls} />
        </label>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <button
        className={btnPrimary}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            const r = await api<{ id: number }>("POST", "/api/admin/duty/periods", { name, startsOn, weeks: Number(weeks) });
            router.push(`/woadmin/duty/${r.id}`);
          } catch (e) {
            setErr((e as Error).message);
            setBusy(false);
          }
        }}
      >
        יצירת הסידור
      </button>
    </div>
  );
}

export function PublishButton({ periodId, status }: { periodId: number; status: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: "publish" | "unpublish") {
    if (action === "publish" && !confirm("לפרסם? כל מי שכבר משובץ/ת יקבל/תקבל מייל, והמשבצות הפנויות ייפתחו להרשמה ב\"החשבון שלי\".")) return;
    setBusy(true);
    try {
      const r = await api<{ sent: number }>("PATCH", `/api/admin/duty/periods/${periodId}`, { action });
      setMsg(action === "publish" ? `פורסם. נשלחו ${r.sent} מיילים.` : "הוחזר לטיוטה");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex items-center gap-2">
      {status === "draft" ? (
        <button className={btnPrimary} disabled={busy} onClick={() => run("publish")}>
          פרסום הסידור
        </button>
      ) : status === "published" ? (
        <>
          <button className={btnSecondary} disabled={busy} onClick={() => run("publish")} title="שולח מייל רק למי שעוד לא קיבל/ה">
            מייל לשיבוצים חדשים
          </button>
          <button className="text-sm text-stone-500 underline" disabled={busy} onClick={() => run("unpublish")}>
            החזרה לטיוטה
          </button>
        </>
      ) : null}
      {msg && <span className="text-sm text-stone-600">{msg}</span>}
    </span>
  );
}
