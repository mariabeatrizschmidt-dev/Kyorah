import type { Metadata } from "next";
import "./globals.css";
import "@/components/brand.css";

export const metadata: Metadata = {
  title: "Kyorah — Intelligence, without boundaries",
  description: "Kyorah Exodum — AI Workspace & Developer Platform.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
