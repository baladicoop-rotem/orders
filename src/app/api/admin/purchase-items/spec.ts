import { bool, intOrNull, num, str } from "@/lib/fields";

export const PURCHASE_ITEM_FIELDS = {
  supplier_id: intOrNull,
  name: str,
  supplier_price: num,
  whole_units_only: bool,
  sort_order: num,
  is_active: bool,
};
