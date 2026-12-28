import type { Metadata } from "next";
import { Barlow_Condensed, DM_Sans } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
});

const barlow = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Inventarios Etiopia",
  description: "Inventario diario de cocina, bar y meseros",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${dmSans.variable} ${barlow.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <Suspense
          fallback={
            <main className="mx-auto max-w-screen-2xl px-5 py-10 text-sm text-[var(--muted)]">
              Cargando…
            </main>
          }
        >
          {children}
        </Suspense>
      </body>
    </html>
  );
}
