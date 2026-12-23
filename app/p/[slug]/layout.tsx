import type { Metadata } from "next";
import localFont from "next/font/local";

const satoshi = localFont({
  src: [
    { path: "../../fonts/Satoshi-Regular.woff2", weight: "300 400", style: "normal" },
    { path: "../../fonts/Satoshi-Medium.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/Satoshi-Bold.woff2", weight: "600 900", style: "normal" },
  ],
  variable: "--font-satoshi",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Proposta de Patrocínio — Jards",
};

export default function PropostaLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className={`${satoshi.variable} min-h-screen bg-[#282525]`} style={{ fontFamily: "var(--font-satoshi), system-ui, sans-serif" }}>
      {children}
    </div>
  );
}
