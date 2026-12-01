import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/manrope";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "RE-HUMAN | Casal Odonto", template: "%s | RE-HUMAN" },
  description: "Portal de gestão de pessoas da Casal Odonto.",
  icons: { icon: "/brand/re-human-simbolo.png" },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
