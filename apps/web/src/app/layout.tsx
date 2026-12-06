import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Claudix",
  description: "Local workspace for Claude Code",
};

const BOOT = `try{var p=JSON.parse(localStorage.getItem("claudix.ui")||"null");if(p){var r=document.documentElement;r.classList.toggle("dark",p.theme!=="light");var f=Number(p.fontSize);if(f>=12&&f<=18)r.style.setProperty("--ui-font-size",String(f))}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        {/* Apply the saved theme and size before first paint, so there's no flash. */}
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body className="h-full bg-background font-sans text-foreground">{children}</body>
    </html>
  );
}
