import { bool, str, type Coerce } from "@/lib/fields";

const status: Coerce = (v) => (v === "active" || v === "inactive" ? v : "pending");
const email: Coerce = (v) => String(v ?? "").trim().toLowerCase();

export const CUSTOMER_FIELDS = {
  name: str,
  phone: str,
  email,
  address: str,
  notes: str,
  on_mailing_list: bool,
  is_duty_participant: bool,
  status,
};
