"use client";

import { adminSessionSchema } from "@ollu/contracts";
import { clearAdminQueue } from "./queries";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, requestJson } from "@/lib/api";
import { useRetryMessage } from "@/lib/use-retry-message";

export function AdminForm({ signedIn }: { signedIn: boolean }) {
  const cache = useQueryClient();
  function changeSession() {
    clearAdminQueue(cache);
    window.location.reload();
  }
  const t = useTranslations("admin");
  const form = useRef<HTMLFormElement>(null);
  const mutation = useMutation({
    mutationFn: () => requestJson(signedIn ? "/admin/logout" : "/admin/login", adminSessionSchema, {
      credentials: "include",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: signedIn ? undefined : JSON.stringify(Object.fromEntries(new FormData(form.current!))),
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
      <Button className="h-11" type="submit" disabled={isPending} variant={signedIn ? "outline" : "default"}>
        {t(isPending ? "pending" : signedIn ? "logout" : "login")}
      </Button>
    </form>
  );
}
