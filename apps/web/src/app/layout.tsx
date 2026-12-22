import { getRequestInterfaceLanguage } from "@/lib/interface-language";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = { title: "Ollu.tv" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const language = getRequestInterfaceLanguage((await headers()).get("accept-language"));

  return (
    <html lang={language} suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey="ollu.theme">
          <Providers initialLanguage={language}>{children}</Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
