import { Frank_Ruhl_Libre, Heebo } from "next/font/google";

const frankRuhl = Frank_Ruhl_Libre({
  subsets: ["hebrew", "latin"],
  weight: ["500", "700"],
  variable: "--font-frank-ruhl",
});

const heebo = Heebo({
  subsets: ["hebrew", "latin"],
  weight: ["400", "500", "700"],
  variable: "--font-heebo",
});

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${frankRuhl.variable} ${heebo.variable} font-sans bg-parchment text-ink min-h-screen`}>
      {children}
    </div>
  );
}
