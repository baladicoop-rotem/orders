import { bool, num, str, type Coerce } from "@/lib/fields";

const email: Coerce = (v) => String(v ?? "").trim().toLowerCase();
const method: Coerce = (v) => (v === "email_code" ? "email_code" : "google");

export const USER_FIELDS = { name: str, phone: str, email, login_method: method, sort_order: num, is_active: bool };
