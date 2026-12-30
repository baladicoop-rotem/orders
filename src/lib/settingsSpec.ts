// The settings an admin can edit at /woadmin/settings, with their labels.
// The keys and defaults are seeded by db/seed.mjs. POST /api/admin/settings
// accepts only these keys. Message templates (kind "template") have their
// defaults in messageTemplates.ts instead: an empty value means the default.
import { MESSAGE_TEMPLATES } from "./messageTemplates";

export type SettingField = {
  key: string;
  label: string;
  kind: "number" | "text" | "textarea" | "dow" | "time" | "contacts" | "template";
  help?: string;
};

export const SETTING_GROUPS: { title: string; fields: SettingField[] }[] = [
  {
    title: "תוספת לא-משתתפים בתורנות",
    fields: [
      { key: "surcharge_threshold", label: "סף (₪, סכום מוצרים)", kind: "number" },
      { key: "surcharge_low", label: "תוספת מתחת לסף (₪)", kind: "number" },
      { key: "surcharge_high", label: "תוספת מהסף ומעלה (₪)", kind: "number" },
    ],
  },
  {
    title: "לוח הזמנים השבועי",
    fields: [
      { key: "open_dow", label: "יום פתיחה אוטומטית", kind: "dow" },
      { key: "open_time", label: "שעת פתיחה", kind: "time" },
      { key: "default_pickup_dow", label: "יום איסוף ברירת מחדל", kind: "dow" },
      {
        key: "closed_message",
        label: "הודעה כשההזמנות סגורות",
        kind: "textarea",
      },
    ],
  },
  {
    title: "מיילים והודעות",
    fields: [
      { key: "distribution_group_name", label: "שם קבוצת החלוקה בווטסאפ (במייל האישור)", kind: "text" },
      {
        key: "email_contacts",
        label: "אנשי קשר במייל האישור",
        kind: "contacts",
        help: "מופיעים תחת \"לשאלות, תיקונים ותוספות\".",
      },
      { key: "admin_email", label: "מייל המנהלים לתזכורות (אפשר כמה, מופרדים בפסיק)", kind: "text" },
      { key: "debt_reminder_min", label: "תזכורת חוב: רק לחוב מעל (₪)", kind: "number" },
    ],
  },
  {
    title: "חשבונות ותורנות",
    fields: [
      { key: "account_session_days", label: "\"החשבון שלי\" נשאר מחובר (ימים)", kind: "number" },
      { key: "duty_release_days", label: "שחרור עצמי של תורנות עד (ימים לפני)", kind: "number" },
    ],
  },
  {
    title: "נוסחי הודעות לתורנים ולקבוצה",
    fields: MESSAGE_TEMPLATES.map((t) => ({
      key: t.key,
      label: t.label,
      kind: "template" as const,
      help: `אפשר להשתמש ב: ${t.placeholders.map((p) => `{${p}}`).join(" ")}. שורה שבה ערך כזה ריק לא תופיע. ריק לגמרי = נוסח ברירת המחדל.`,
    })),
  },
];

export const SETTING_KEYS = new Set(SETTING_GROUPS.flatMap((g) => g.fields.map((f) => f.key)));
