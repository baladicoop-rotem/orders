// Placeholder dashboard; the full one (spec 4.1) lands with the accounts
// screens later in phase 3.
import Link from "next/link";

export default function DashboardPage() {
  return (
    <main>
      <h1 className="text-2xl font-bold mb-4">לוח בקרה</h1>
      <Link href="/woadmin/rounds" className="text-green-700 underline">
        סבבים
      </Link>
    </main>
  );
}
