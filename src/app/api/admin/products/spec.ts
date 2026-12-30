import { bool, intOrNull, num, str, strOrNull, type Coerce } from "@/lib/fields";

const source: Coerce = (v) => (v === "weekly_supplier" ? "weekly_supplier" : "stock");
const divisor: Coerce = (v) => (Number(v) > 0 ? Number(v) : 1);

export const PRODUCT_FIELDS = {
  name_he: str,
  short_name_he: str,
  description: str,
  price: num,
  category_id: intOrNull,
  supplier_id: intOrNull,
  source,
  purchase_item_id: intOrNull,
  per_purchase_unit: divisor,
  image_url: strOrNull,
  is_available: bool,
  sort_order: num,
};

/** A weekly-supplier product needs a supplier, or it would never be orderable. */
export function productError(v: Record<string, unknown>, isNew: boolean): string | null {
  if ((isNew || "name_he" in v) && !v.name_he) return "שם נדרש";
  if (v.source === "weekly_supplier" && "supplier_id" in v && !v.supplier_id) return "למוצר של ספק השבוע חייב להיות ספק";
  if ("price" in v && Number(v.price) < 0) return "מחיר לא תקין";
  return null;
}
