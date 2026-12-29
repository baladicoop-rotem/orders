export function toIntlPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("972")) return digits;
  if (digits.startsWith("0")) return "972" + digits.slice(1);
  return digits;
}

// Walaja's per-round group invite links were removed in the fork. Baladi adds
// members to each week's distribution group by hand (see docs/PLAN.md), so this
// stays empty until that flow is built; an empty map means no invite is shown.
export const WHATSAPP_GROUP_LINKS: Record<string, string> = {};

export function waLink(phone: string, text: string): string {
  return `https://wa.me/${toIntlPhone(phone)}?text=${encodeURIComponent(text)}`;
}
