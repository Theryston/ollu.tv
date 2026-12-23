"use client";

import { LoadingRows, Skeleton } from "@/components/ui/skeleton";
import { adminSessionSchema } from "@ollu/contracts";
import { adminRequest, clearAdminQueue, renewSession } from "./queries";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { redirect, useSearchParams } from "next/navigation";
import { getPathname, usePathname } from "@/i18n/navigation";
import { directory } from "./routes";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, requestJson } from "@/lib/api";
import { useRetryMessage } from "@/lib/use-retry-message";

export function AdminForm({ signedIn, returnTo = directory }: { signedIn: boolean; returnTo?: string }) {
  const locale = useLocale();
  const cache = useQueryClient();
  function changeSession() {
    clearAdminQueue(cache);
    window.location.replace(getPathname({ href: signedIn ? "/admin/login" : returnTo, locale }));
  }
  const t = useTranslations("admin");
  const form = useRef<HTMLFormElement>(null);
  const mutation = useMutation({
    mutationFn: () => signedIn
      ? adminRequest("/admin/logout", adminSessionSchema, { method: "POST" })
      : requestJson("/admin/login", adminSessionSchema, {
          credentials: "include",
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(new FormData(form.current!))),
        }),
    retry: false,
    onSuccess: changeSession,
    onError: (error) => {
      if (signedIn && error instanceof ApiError && error.status === 401) changeSession();
    },
  });
  const { error, isPending } = mutation;
  const invalid = error instanceof ApiError && [400, 401].includes(error.status);
  const retry = useRetryMessage(error instanceof ApiError ? error.retryAt : undefined);
  return (
    <form className="grid min-w-0 gap-4" ref={form} onSubmit={(event) => {
      event.preventDefault();
      mutation.mutate();
    }}>
      {!signedIn && (
        <>
          <label className="grid min-w-0 gap-2 text-sm font-medium">
            {t("email")}
            <Input type="email" name="email" autoComplete="username" required maxLength={254} />
          </label>
          <label className="grid min-w-0 gap-2 text-sm font-medium">
            {t("password")}
            <Input type="password" name="password" autoComplete="current-password" required maxLength={1024} />
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {retry ?? t(invalid && !signedIn ? "invalid" : "failure")}
        </p>
      )}
      <Button className="h-11 max-[361px]:px-3" type="submit" disabled={isPending} variant={signedIn ? "outline" : "default"}>
        {isPending ? <Skeleton label={t("pending")} className="h-4 w-14 bg-current/20" /> : t(signedIn ? "logout" : "login")}
      </Button>
    </form>
  );
}

export function LoginRedirect() {
  const locale = useLocale();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const returnTo = query ? pathname + "?" + query : pathname;
  return redirect(getPathname({ locale, href: { pathname: "/admin/login", query: { returnTo } } }));
}

export function RefreshSession() {
  const t = useTranslations("admin");
  const renewal = useMutation({
    mutationFn: renewSession,
    retry: false,
    onSuccess: () => window.location.reload(),
  });
  const { mutate } = renewal;
  useEffect(() => { mutate(); }, [mutate]);
  const denied = renewal.error instanceof ApiError && [401, 403].includes(renewal.error.status);
  if (denied) return <LoginRedirect />;
  return (
    <main className="mx-auto mt-[12vh] grid max-w-sm gap-4 rounded-xl border bg-card p-5 sm:p-8">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      {renewal.isError ? (
        <>
          <p role="alert" className="text-destructive">{t("failure")}</p>
          <Button type="button" onClick={() => mutate()}>{t("retry")}</Button>
        </>
      ) : <LoadingRows count={2} label={t("pending")} />}
    </main>
  );
}
