import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "ScrollMi",
  description: "Scroll reels until we know you. Find out your four-letter type.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
