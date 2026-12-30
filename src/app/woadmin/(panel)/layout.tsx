import Link from "next/link";
import LogoutButton from "@/components/LogoutButton";
import AdminNavDropdown from "@/components/AdminNavDropdown";
import BrandMark from "@/components/BrandMark";

// Admin-only (src/middleware.ts). Menu per spec 4.
const NAV = [
  { href: "/woadmin", label: "לוח בקרה" },
  { href: "/woadmin/rounds", label: "סבבים" },
  { href: "/woadmin/orders", label: "הזמנות" },
  { href: "/woadmin/customers", label: "לקוחות" },
  { href: "/woadmin/accounts", label: "חשבונות" },
  { href: "/woadmin/duty", label: "תורנויות" },
  { href: "/woadmin/purchasing", label: "רכש לספקים" },
  { href: "/woadmin/surplus", label: "עודפים" },
  { href: "/woadmin/wallet", label: "ארנק" },
  { href: "/woadmin/reports", label: "דוחות" },
  { href: "/woadmin/products", label: "מוצרים" },
];

const SETTINGS_NAV = [
  { href: "/woadmin/settings", label: "הגדרות כלליות" },
  { href: "/woadmin/suppliers", label: "ספקים ופריטי רכש" },
  { href: "/woadmin/categories", label: "קטגוריות" },
  { href: "/woadmin/users", label: "מנהלים" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="bg-teal-900 text-white no-print border-b-4 border-orange-500">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between flex-wrap gap-2">
          <Link href="/woadmin" className="flex items-center gap-2 font-bold">
            <BrandMark className="w-7 h-7" />
            ניהול — בלדי בקטמון
          </Link>
          <nav className="flex gap-4 items-center text-sm flex-wrap">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="hover:underline">
                {n.label}
              </Link>
            ))}
            <AdminNavDropdown label="הגדרות" items={SETTINGS_NAV} />
            <Link href="/" className="opacity-75 hover:underline" target="_blank">
              צפייה באתר
            </Link>
            <LogoutButton />
          </nav>
        </div>
      </header>
      <div className="max-w-6xl mx-auto p-4">{children}</div>
    </div>
  );
}
