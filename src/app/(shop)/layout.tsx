import Link from "next/link";
import { Rubik } from "next/font/google";
import BrandMark from "@/components/BrandMark";

const rubik = Rubik({
  subsets: ["hebrew", "latin"],
  weight: ["400", "500", "700"],
  variable: "--font-rubik",
});

// Storefront look (tailwind.config.ts): a teal brand bar on a cool light
// background. The admin panel keeps stock Tailwind colors.
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${rubik.variable} font-sans bg-paper text-ink min-h-screen`}>
      <header className="bg-basil-800 text-white no-print">
        <div className="max-w-3xl mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark className="w-9 h-9" />
            <span className="leading-tight">
              <span className="block font-bold text-lg tracking-tight">בלדי בקטמון</span>
              <span className="block text-xs text-basil-100">קואופ ירקות ומוצרים שכונתי</span>
            </span>
          </Link>
          <Link href="/account" className="text-sm bg-white/10 hover:bg-white/20 rounded-full px-3 py-1.5">
            החשבון שלי
          </Link>
        </div>
      </header>
      {children}
    </div>
  );
}
