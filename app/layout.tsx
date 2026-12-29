import type { Metadata } from "next";
import { Figtree, Geist_Mono } from "next/font/google";
import "./globals.css";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "SignBridge Live — Clinical Sign Language Interpreter",
  description:
    "Real-time browser-based sign language interpreter with on-device MediaPipe hand tracking, multilingual speech synthesis, and structured clinical SOAP documentation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${figtree.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body
        className="min-h-full bg-[#f8fafc] text-[#0f172a] font-sans antialiased selection:bg-[#ccfbf1] selection:text-[#115e59]"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
