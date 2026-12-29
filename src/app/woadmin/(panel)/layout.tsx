import Link from "next/link";
import LogoutButton from "@/components/LogoutButton";
import AdminNavDropdown from "@/components/AdminNavDropdown";
import { getSessionRole } from "@/lib/auth";

const NAV = [
  { href: "/woadmin/products", label: "מוצרים" },
  { href: "/woadmin", label: "הזמנות" },
  { href: "/woadmin/reports/suppliers", label: "דו\"ח ספקים" },
  { href: "/woadmin/reports/items", label: "דו\"ח לפי מוצר" },
  { href: "/woadmin/assignments", label: "שיבוץ מתנדבים" },
  { href: "/woadmin/reports/distribution", label: "דו\"ח חלוקה" },
  { href: "/woadmin/labels", label: "מדבקות" },
  { href: "/woadmin/bookkeeping", label: "הנהלת חשבונות" },
  { href: "/woadmin/reports/rounds-comparison", label: "השוואת סבבים" },
];

const SETTINGS_NAV = [
  { href: "/woadmin/settings", label: "הגדרות כלליות" },
  { href: "/woadmin/pickup-points", label: "נקודות איסוף" },
  { href: "/woadmin/suppliers", label: "ספקים" },
  { href: "/woadmin/categories", label: "קטגוריות" },
  { href: "/woadmin/users", label: "ניהול משתמשים" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const role = await getSessionRole();
  const isAdmin = !!role?.isAdmin;

  return (
    <div className="min-h-screen">
      <header className="bg-green-800 text-white no-print">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between flex-wrap gap-2">
          <span className="font-bold">ניהול — בלדי בקטמון</span>
          <nav className="flex gap-4 items-center text-sm flex-wrap">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="hover:underline">
                {n.label}
              </Link>
            ))}
            {isAdmin && <AdminNavDropdown label="הגדרות" items={SETTINGS_NAV} />}
            <Link href="/" className="opacity-75 hover:underline" target="_blank">
              צפייה באתר
            </Link>
            <LogoutButton />
          </nav>
        </div>
      </header>
      <div className="max-w-5xl mx-auto p-4">{children}</div>
    </div>
  );
}
