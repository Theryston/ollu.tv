"use client";

import { confirmedGuestSessionSchema, type AgeConfirmation, type PresenceGroup } from "@ollu/contracts";
import { useMutation } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useRetryMessage } from "@/lib/use-retry-message";
import { ApiError, requestJson } from "@/lib/api";
import { openSession } from "./use-presence";

function confirmAge() {
  return requestJson("/guest/confirm-age", confirmedGuestSessionSchema, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ageConfirmed: true } satisfies AgeConfirmation),
    signal: AbortSignal.timeout(8_000),
  });
}

function AgeForm({ onConfirmed }: { onConfirmed: () => void }) {
  const t = useTranslations("home");
  const [confirmed, setConfirmed] = useState(false);
  const save = useMutation({ mutationFn: confirmAge, networkMode: "always" });

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed && !save.isPending) save.mutate(undefined, { onSuccess: onConfirmed });
      }}
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
        <Checkbox
          className="size-5"
          required
          disabled={save.isPending}
          checked={confirmed}
          onCheckedChange={(checked) => setConfirmed(checked === true)}
        />
        {t("ageCheck")}
      </label>
      {save.isError && <p role="alert" className="text-sm text-destructive">{t("confirmationFailed")}</p>}
      <Button type="submit" className="min-h-11" disabled={!confirmed || save.isPending}>
        {save.isPending ? t("confirming") : t("continue")}
      </Button>
    </form>
  );
}

type EntryProps = {
  verifying: boolean;
  summary: string;
  group: PresenceGroup;
  onStart: (group: PresenceGroup) => void;
};

export function EntryDialog({ summary, group, onStart, verifying }: EntryProps) {
  const t = useTranslations("home");
  const [selection, setSelection] = useState({ summary, group });
  const [open, setOpen] = useState(false);
  const session = useMutation({ mutationFn: openSession, networkMode: "always" });

  const guidance = useRetryMessage(session.error instanceof ApiError ? session.error.retryAt : undefined);

  function enter(reviewed: PresenceGroup) {
    setOpen(false);
    onStart(reviewed);
  }

  function start() {
    // Recheck the active cookie on every Start, including in tabs opened before confirmation.
    setSelection({ summary, group });
    session.mutate(AbortSignal.timeout(8_000), {
      onSuccess: ({ ageConfirmed }) => ageConfirmed ? enter(group) : setOpen(true),
      onError: () => setOpen(true),
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => next ? start() : setOpen(false)}>
      <DialogTrigger asChild>
        <Button data-start disabled={session.isPending || verifying}
          className="min-h-[46px] w-full justify-between text-[15px] font-[650] has-[>svg]:px-[18px]">
          {session.isPending || verifying ? t("checkingAccess") : t("start")}
          <ArrowUpRight aria-hidden className="size-[18px]" />
        </Button>
      </DialogTrigger>
      <DialogContent onCloseAutoFocus={(event) => {
        const action = document.querySelector<HTMLButtonElement>("[data-search-actions] button");
        if (!action) return;
        event.preventDefault();
        action.focus({ preventScroll: true });
      }}>
        <DialogHeader>
          <DialogTitle>{t("beforeJoining")}</DialogTitle>
          <p className="text-sm font-semibold text-primary">{selection.summary}</p>
          <DialogDescription className="text-[15px] leading-relaxed" aria-live="polite">
            {session.isError ? guidance ?? t("accessFailed") : t("history")}
          </DialogDescription>
        </DialogHeader>
        {!session.isError ? (
          <AgeForm onConfirmed={() => enter(selection.group)} />
        ) : (
          <DialogClose asChild>
            <Button autoFocus className="min-h-11">{t("back")}</Button>
          </DialogClose>
        )}
      </DialogContent>
    </Dialog>
  );
}
