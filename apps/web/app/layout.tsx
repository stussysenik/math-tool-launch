import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Verified Math Engine",
  description:
    "Every step CAS-checked before you see it. Lean-certified where mathematics allows. Honest where it doesn't.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-50 text-zinc-900 antialiased">{children}</body>
    </html>
  );
}
