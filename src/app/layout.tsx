import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "בלדי בקטמון — הזמנות הקואופ",
  description: "הזמנת ארגז ירקות ומוצרים שבועית מהקואופ — איסוף בימי חמישי",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="he" dir="rtl">
      <body className="antialiased bg-stone-50 text-stone-900">{children}</body>
    </html>
  );
}
