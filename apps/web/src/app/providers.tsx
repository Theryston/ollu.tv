"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { InterfaceLanguageProvider } from "@/lib/interface-language";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <InterfaceLanguageProvider>{children}</InterfaceLanguageProvider>
    </QueryClientProvider>
  );
}
