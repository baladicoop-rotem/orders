// Editable wording of the duty and group messages (spec 6), seeded from the
// duty sheet's "ניסוחי הודעות" tab. Admins edit them at /woadmin/settings; an
// empty setting means the default below. Client-safe: no imports.
//
// A template is plain text with {placeholders}. fillTemplate() (domain.ts)
// drops any line whose placeholder came out empty, so a line like
// "הארנק אצל {ארנק_אצל}." only appears when someone else holds the wallet.

export type TemplateKey =
  | "msg_transport_confirm"
  | "msg_transport_details"
  | "msg_host_confirm"
  | "msg_host_details"
  | "msg_host_group"
  | "msg_morning_group";

export type TemplateSpec = { key: TemplateKey; label: string; placeholders: string[]; default: string };

const COMMON = ["שם", "תאריך", "שעות", "ספק"];

export const MESSAGE_TEMPLATES: TemplateSpec[] = [
  {
    key: "msg_transport_confirm",
    label: "מוביל/ה — בקשת אישור (מוצאי שבת)",
    placeholders: [...COMMON, "מארח", "ארנק_אצל", "קישור_אישור"],
    default: [
      "הי {שם}. רק מוודאים שאפשר לך להוביל ירקות ב{תאריך} (זה התור שלך).",
      "ספק השבוע: {ספק}.",
      "החלוקה אצל {מארח}.",
      "הארנק עדיין לא אצלך, יש לאסוף אותו מ{ארנק_אצל}.",
      "לאישור: {קישור_אישור}",
      "אם משהו השתנה, נא לעדכן את המנהלים בהקדם. תודה!",
    ].join("\n"),
  },
  {
    key: "msg_transport_details",
    label: "מוביל/ה — פרטים (רביעי)",
    placeholders: [...COMMON, "מארח", "לאסוף", "לשלם", "בארנק", "חסר", "ארנק_אצל", "כתובת", "קישור_ספק"],
    default: [
      "הי {שם}.",
      "תזכורת לקראת התורנות מחר, {תאריך}: לדבר היום עם {ספק} ולתאם שעת איסוף. וכמובן גם עם {מארח} שמחלק/ת.",
      "לאסוף: {לאסוף}.",
      "התשלום לספק הוא {לשלם}. בארנק אמורים להיות {בארנק}.",
      "חסרים בארנק {חסר}. אם משלימים מכסף שלך, נא לרשום \"הוספתי כסף\" במסך הארנק, וזה ייכנס לזכות בחשבון שלך.",
      "הארנק אצל {ארנק_אצל}.",
      "כתובת החלוקה: {כתובת}.",
      "מסך הספק וכפתור \"שילמתי\": {קישור_ספק}",
      "תודה רבה! בלדי בקטמון",
    ].join("\n"),
  },
  {
    key: "msg_host_confirm",
    label: "מארח/ת — בקשת אישור (מוצאי שבת)",
    placeholders: [...COMMON, "קישור_אישור"],
    default: [
      "הי {שם}. רק מוודאים שאפשר לך לארח את חלוקת הירקות ב{תאריך}.",
      "שעות האיסוף: {שעות}.",
      "לאישור: {קישור_אישור}",
      "אם משהו השתנה, נא לעדכן את המנהלים בהקדם. תודה!",
    ].join("\n"),
  },
  {
    key: "msg_host_details",
    label: "מארח/ת — פרטים (רביעי)",
    placeholders: [...COMMON, "הזמנות", "לחלק", "מוביל_הבא", "קישור_חלוקה", "קישור_קליטה", "קישור_ארנק"],
    default: [
      "הי {שם}.",
      "תזכורת לקראת האירוח מחר, {תאריך}.",
      "{הזמנות} הזמנות.",
      "את הירקות יש לחלק: {לחלק}.",
      "שעות האיסוף: {שעות}.",
      "כשהסלים מוכנים יש לשלוח הודעה בקבוצה עם השעות והכתובת. הודעה מוכנה, מדבקות ורשימת איסוף: {קישור_חלוקה}",
      "בסוף: לקלוט את התשלומים ({קישור_קליטה}) ולספור את הכסף בארנק ({קישור_ארנק}).",
      "בנוסף, {מוביל_הבא} בתורנות הובלה בשבוע הבא. כדאי שהארנק יעבור אליו/ה.",
      "תודה! בלדי בקטמון",
    ].join("\n"),
  },
  {
    key: "msg_host_group",
    label: "הודעת המארח/ת לקבוצה (הסלים מוכנים)",
    placeholders: ["תאריך", "שעות", "מארח", "כתובת", "קישור_סיכום"],
    default: [
      "הסלים מוכנים! 🧺",
      "איסוף ב{תאריך}.",
      "שעות: {שעות}.",
      "כתובת: {כתובת}",
      "אצל {מארח}",
      "נא להביא שקיות רב-פעמיות ומזומן.",
      "פירוט ההזמנות וכמה לשלם: {קישור_סיכום}",
    ].join("\n"),
  },
  {
    key: "msg_morning_group",
    label: "הודעת בוקר לקבוצת החלוקה",
    placeholders: ["תאריך", "שעות", "מוביל", "קישור_סיכום"],
    default: [
      "בוקר אור! היום איסוף הסלים.",
      "שעות האיסוף: {שעות}.",
      "הרשימה מעודכנת — פירוט ההזמנות וכמה לשלם: {קישור_סיכום}",
      "{מוביל} מוביל/ה השבוע.",
      "בבקשה להגיע עם מזומן לתשלום ושקיות רב-פעמיות. נחכה לעדכונים נוספים כאן מהמארח/ת. תודה",
    ].join("\n"),
  },
];

export const TEMPLATE_DEFAULTS: Record<string, string> = Object.fromEntries(MESSAGE_TEMPLATES.map((t) => [t.key, t.default]));
