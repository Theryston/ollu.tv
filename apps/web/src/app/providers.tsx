"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { InterfaceLanguage } from "@/lib/interface-language";
import { InterfaceLanguageProvider } from "@/lib/interface-language-provider";

export function Providers({
  children,
  initialLanguage,
}: {
  children: ReactNode;
  initialLanguage: InterfaceLanguage;
}) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <InterfaceLanguageProvider initialLanguage={initialLanguage}>{children}</InterfaceLanguageProvider>
    </QueryClientProvider>
  );
}
