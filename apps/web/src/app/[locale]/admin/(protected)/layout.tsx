import type { ReactNode } from "react";
import { AccessGate } from "@/features/admin/access";
import { SessionBoundary } from "@/features/admin/session-boundary";
import { AdminHeader } from "@/features/admin/admin-header";

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  return (
    <AccessGate>
      <SessionBoundary>
        <AdminHeader />
        <main className="mx-auto max-w-[1200px] space-y-5 px-4 py-6 sm:px-8 sm:py-9">
          {children}
        </main>
      </SessionBoundary>
    </AccessGate>
  );
}
