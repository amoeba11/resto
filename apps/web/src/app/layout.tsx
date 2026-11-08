import type { Metadata } from "next";
import "@resto/ui/globals.css";

export const metadata: Metadata = {
  title: "Resto",
  description: "AI operations platform for restaurant owners",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
