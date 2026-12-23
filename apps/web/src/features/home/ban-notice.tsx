import { appealReceiptSchema, type GuestBan, type SubmitAppeal } from "@ollu/contracts";
import { useMutation } from "@tanstack/react-query";
import { Scale } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, requestJson } from "@/lib/api";

export function BanNotice({ until, banId, appealed }: GuestBan) {
  const locale = useLocale();
  const t = useTranslations("home");
  const a = useTranslations("appeals");
  const [writing, setWriting] = useState(false);
  const submit = useMutation({
    retry: false, gcTime: 0, networkMode: "always",
    mutationFn: (note: string) => requestJson("/guest/appeals", appealReceiptSchema, {
      credentials: "include", method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note, banId, until } satisfies SubmitAppeal), signal: AbortSignal.timeout(8000),
    }),
  });
  const stale = submit.error instanceof ApiError && [403, 409].includes(submit.error.status);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("banned")}</DialogTitle>
        <DialogDescription className="text-[15px] leading-relaxed">
          {until === null ? t("indefiniteBan") : <>
            {t("temporaryBan")}
            <time className="mt-2 block font-semibold text-foreground" dateTime={new Date(until).toISOString()}>
              {new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "long" }).format(until)}
            </time>
          </>}
        </DialogDescription>
      </DialogHeader>
      {appealed || submit.isSuccess ? <p role="status" className="rounded-lg bg-accent p-3 text-sm text-accent-foreground">{a("sent")}</p>
        : stale ? <p role="alert">{a("stale")}</p>
        : writing ? (
          <form className="grid gap-3" onSubmit={event => {
            event.preventDefault();
            if (!submit.isPending) submit.mutate(String(new FormData(event.currentTarget).get("note") ?? ""));
          }}>
            <label className="grid gap-2 text-sm font-medium">
              {a("note")}
              <Textarea autoFocus name="note" maxLength={600} readOnly={submit.isPending} className="max-h-32" />
            </label>
            {submit.isError && <p role="alert" className="text-sm text-destructive">{a("failed")}</p>}
            <Button className="h-11" disabled={submit.isPending}>
              {submit.isPending ? <Skeleton className="h-4 w-24" label={a("send")} /> : a("send")}
            </Button>
          </form>
        ) : <Button className="h-11" onClick={() => setWriting(true)}><Scale aria-hidden />{a("start")}</Button>}
    </>
  );
}
