import type { Metadata } from "next";
import { assetUrl } from "@/lib/assetUrl";
import "./globals.css";
export const metadata: Metadata = {
  title: "ScrollMi",
  description: "Scroll reels until we know you. Find out your four-letter type.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased" style={{ ["--paper" as string]: `url(${assetUrl("/receipts/paper.webp")})` }}>{children}</body>
    </html>
  );
}
