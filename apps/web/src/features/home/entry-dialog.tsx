"use client";

import { confirmedGuestSessionSchema, type AgeConfirmation } from "@ollu/contracts";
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
import { requestJson } from "@/lib/api";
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

export function EntryDialog({ summary }: { summary: string }) {
  const t = useTranslations("home");
  const [selection, setSelection] = useState("");
  const [step, setStep] = useState<"closed" | "age" | "failed" | "unavailable">("closed");
  const session = useMutation({ mutationFn: openSession, networkMode: "always" });

  function enter() {
    setStep("unavailable");
  }

  function start() {
    // Recheck the active cookie on every Start, including in tabs opened before confirmation.
    setSelection(summary);
    session.mutate(AbortSignal.timeout(8_000), {
      onSuccess: ({ ageConfirmed }) => ageConfirmed ? enter() : setStep("age"),
      onError: () => setStep("failed"),
    });
  }

  return (
    <Dialog open={step !== "closed"} onOpenChange={(open) => open ? start() : setStep("closed")}>
      <DialogTrigger asChild>
        <Button disabled={session.isPending}
          className="min-h-[46px] w-full justify-between text-[15px] font-[650] has-[>svg]:px-[18px]">
          {session.isPending ? t("checkingAccess") : t("start")}
          <ArrowUpRight aria-hidden className="size-[18px]" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{step === "unavailable" ? t("unavailable") : t("beforeJoining")}</DialogTitle>
          <p className="text-sm font-semibold text-primary">{selection}</p>
          <DialogDescription className="text-[15px] leading-relaxed" aria-live="polite">
            {step === "unavailable" ? t("unavailableBody") : step === "failed" ? t("accessFailed") : t("history")}
          </DialogDescription>
        </DialogHeader>
        {step === "age" ? (
          <AgeForm onConfirmed={enter} />
        ) : (
          <DialogClose asChild>
            <Button autoFocus className="min-h-11">{t("back")}</Button>
          </DialogClose>
        )}
      </DialogContent>
    </Dialog>
  );
}
