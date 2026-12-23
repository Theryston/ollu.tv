import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { cache, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { LoginRedirect, RefreshSession } from "./admin-form";
import { adminSession } from "./queries";

// Layouts persist across navigations. Check every page as well, but only
// perform one server lookup when both render during the same request.
export const currentSession = cache(async () => {
  const jar = await cookies();
  return adminSession(jar.get("ollu.admin")?.value, jar.has("ollu.refresh"));
});

export async function AccessGate({ children }: { children: ReactNode }) {
  const session = await currentSession();
  if (session === "authenticated") return children;
  if (session === "refresh") return <RefreshSession />;
  if (session === "denied") return <LoginRedirect />;
  return <Unavailable />;
}

export async function Unavailable() {
  const t = await getTranslations("admin");
  return (
    <form method="get" className="mx-auto mt-[12vh] grid max-w-sm gap-4 rounded-xl border bg-card p-5 sm:p-8">
      <p role="alert" className="text-destructive">{t("failure")}</p>
      <Button type="submit" className="h-11">{t("retry")}</Button>
    </form>
  );
}
