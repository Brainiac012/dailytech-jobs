import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DailyTech Jobs — US Software Opportunities",
  description: "A daily-updated tracker for US software engineering jobs."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}