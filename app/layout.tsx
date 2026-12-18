import {EmbeddedAlert} from "@/components/home/EmbeddedAlert";
import type { Metadata } from "next";
import {GeistSans as geistSans} from "geist/font/sans";
import {GeistMono as geistMono} from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "https://www.rapid4grad.com",
  ),
  title: {
    default: "RAPID4GRAD｜研究生畢業導航系統",
    template: "%s | RAPID4GRAD",
  },
  description:
    "整合研究進度、教授 Meeting、下一步、論文里程碑與風險提醒，幫助研究生看懂目前研究狀態與接下來最值得處理的事情。",
  icons: {
    icon: "/logo.svg",
  },
  openGraph: {
    title: "RAPID4GRAD｜研究生畢業導航系統",
      description:
        "整合研究進度、教授 Meeting、下一步、論文里程碑與風險提醒。",
    url: "/",
    siteName: "RAPID4GRAD",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "RAPID4GRAD",
      },
    ],
    locale: "zh_TW",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "RAPID4GRAD｜研究生畢業導航系統",
    description: "整合研究進度、教授 Meeting、下一步、論文里程碑與風險提醒。",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant" className={`${geistSans.variable} ${geistMono.variable}`}>
      <head>{process.env.NEXT_PUBLIC_SUPABASE_URL && <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="anonymous" />}</head>
      <body className="antialiased"><EmbeddedAlert/>{children}</body>
    </html>
  );
}
