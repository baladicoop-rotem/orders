// Landing page of the Saturday-night confirmation email. The button POSTs
// the signed link's values (see /api/duty/confirm).
import Link from "next/link";

export const dynamic = "force-dynamic";

export default function DutyConfirmPage({ searchParams }: { searchParams: { s?: string; c?: string; t?: string; done?: string } }) {
  if (searchParams.done !== undefined) {
    return (
      <main className="max-w-md mx-auto p-6 mt-16 text-center space-y-3">
        <p className="text-lg">{searchParams.done === "1" ? "תודה! התורנות אושרה." : "הקישור לא תקין או שהמשבצת כבר לא שלך."}</p>
        <Link href="/account/duty" className="text-teal-800 underline">התורנויות שלי</Link>
      </main>
    );
  }
  return (
    <main className="max-w-md mx-auto p-6 mt-16 text-center space-y-4">
      <p className="text-lg">לאשר את התורנות?</p>
      <form method="post" action="/api/duty/confirm">
        <input type="hidden" name="s" value={searchParams.s || ""} />
        <input type="hidden" name="c" value={searchParams.c || ""} />
        <input type="hidden" name="t" value={searchParams.t || ""} />
        <button className="bg-teal-700 hover:bg-teal-800 text-white rounded-lg px-6 py-2">כן, אני מאשר/ת</button>
      </form>
    </main>
  );
}
