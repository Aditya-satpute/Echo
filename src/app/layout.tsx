import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import { Shell } from "@/components/shell";
import { themeScript } from "@/lib/theme-script";
import "./globals.css";

/** NotionInter is Notion's own cut of Inter. DESIGN-notion.md names Inter as the substitute. */
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Personal Space",
  description: "Notes that help you discover what you never knew you knew.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <Suspense>
          <Shell>{children}</Shell>
        </Suspense>
      </body>
    </html>
  );
}
