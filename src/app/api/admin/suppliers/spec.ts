import { bool, intOrNull, num, str, timeOrNull } from "@/lib/fields";

export const SUPPLIER_FIELDS = {
  name: str,
  alt_name: str,
  phone: str,
  notes: str,
  is_weekly: bool,
  default_close_dow: intOrNull,
  default_close_time: timeOrNull,
  sort_order: num,
  is_active: bool,
};
