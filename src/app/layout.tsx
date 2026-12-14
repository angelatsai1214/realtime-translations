import type { Metadata } from "next";
import { Noto_Sans, Noto_Sans_TC } from "next/font/google";
import "./globals.css";

const notoSans = Noto_Sans({
  variable: "--font-latin",
  subsets: ["latin"],
});

const notoSansTc = Noto_Sans_TC({
  variable: "--font-cjk",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  title: "Beside — speak while the translation follows",
  description:
    "Realtime overlapping voice translation for family calls. Speak in your language; they hear theirs about two seconds later, while you are still talking.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${notoSans.variable} ${notoSansTc.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">{children}</body>
    </html>
  );
}
