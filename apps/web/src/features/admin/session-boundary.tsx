"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { clearAdminQueue } from "./queries";

export function SessionBoundary({ children }: { children: ReactNode }) {
  const t = useTranslations("admin");
  const [idle, setIdle] = useState(false);
  const client = useQueryClient();
  useEffect(() => {
    function pause() {
      clearAdminQueue(client);
      setIdle(true);
    }
    function expire() {
      clearAdminQueue(client);
      window.location.reload();
    }
    const idleLimit = 30 * 60_000;
    let timer = window.setTimeout(pause, idleLimit);
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.query.queryKey[0] !== "admin") return;
      if (event.action.type === "success") {
        window.clearTimeout(timer);
        timer = window.setTimeout(pause, idleLimit);
      } else if (event.action.type === "error") {
        const error = event.action.error;
        if (error instanceof ApiError && [401, 403].includes(error.status)) expire();
      }
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [client]);
  if (!idle) return children;
  return (
    <main className="mx-auto mt-[12vh] grid max-w-sm gap-4 rounded-xl border bg-card p-5 sm:p-8">
      <p role="status">{t("paused")}</p>
      <Button className="h-11" onClick={() => window.location.reload()}>{t("resume")}</Button>
    </main>
  );
}
