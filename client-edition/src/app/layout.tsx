import type { Metadata, Viewport } from "next";
import { Geist_Mono, Onest } from "next/font/google";
import "./globals.css";

const onest = Onest({
  variable: "--font-onest",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  weight: ["400"],
});

export const metadata: Metadata = {
  title: { default: "Earning AI", template: "%s · Earning AI" },
  description: "Seven AI tools for the work that earns, in one workspace. Access by request.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#eceef2",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${onest.variable} ${geistMono.variable} h-full`}>
      <body className="min-h-full bg-canvas font-sans text-body text-primary">{children}</body>
    </html>
  );
}
