import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Fonte do Jards inteiro: a Satoshi, a mesma da Ticketeria (Fontshare, ITF Free Font License;
// public/assets/fontes/LICENCAS.txt). Só tem 400, 500 e 700: o semibold (600) e o extrabold usam o 700.
const satoshi = localFont({
  src: [
    { path: "./fonts/Satoshi-Regular.woff2", weight: "300 400", style: "normal" },
    { path: "./fonts/Satoshi-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Satoshi-Bold.woff2", weight: "600 900", style: "normal" },
  ],
  variable: "--font-satoshi",
  display: "swap",
});

// Só para o russo da Ticketeria (a Satoshi não tem cirílico). Sem pré-carga: o navegador só baixa
// quando uma página em russo usa a fonte.
const googleSans = localFont({
  src: [
    { path: "./fonts/GoogleSans-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/GoogleSans-Medium.ttf", weight: "500", style: "normal" },
    { path: "./fonts/GoogleSans-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "./fonts/GoogleSans-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-google-sans",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Jards — CRM para projetos incentivados",
  description: "Plataforma de CRM e BI para captação de patrocínios incentivados",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${satoshi.variable} ${googleSans.variable} h-full`}>
      <body className="min-h-full" style={{ fontFamily: "var(--font-satoshi), system-ui, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
