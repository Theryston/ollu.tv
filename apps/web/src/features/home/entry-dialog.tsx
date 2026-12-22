"use client";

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

function EntryConfirmation({ summary }: { summary: string }) {
  const t = useTranslations("home");
  const [confirmed, setConfirmed] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{unavailable ? t("unavailable") : t("beforeJoining")}</DialogTitle>
        <p className="text-sm font-semibold text-primary">{summary}</p>
        <DialogDescription className="text-[15px] leading-relaxed" aria-live="polite">
          {unavailable ? t("unavailableBody") : t("history")}
        </DialogDescription>
      </DialogHeader>
      {unavailable ? (
        <DialogClose asChild>
          <Button autoFocus className="min-h-11">
            {t("back")}
          </Button>
        </DialogClose>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (confirmed) setUnavailable(true);
          }}
        >
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
            <Checkbox
              className="size-5"
              required
              checked={confirmed}
              onCheckedChange={(checked) => setConfirmed(checked === true)}
            />
            {t("ageCheck")}
          </label>
          <Button type="submit" className="min-h-11" disabled={!confirmed}>
            {t("continue")}
          </Button>
        </form>
      )}
    </>
  );
}

export function EntryDialog({ summary }: { summary: string }) {
  const t = useTranslations("home");
  // Keep the reviewed selection stable if a late suggestion arrives.
  const [selection, setSelection] = useState("");

  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) setSelection(summary);
      }}
    >
      <DialogTrigger asChild>
        <Button className="min-h-[46px] w-full justify-between text-[15px] font-[650] has-[>svg]:px-[18px]">
          {t("start")}
          <ArrowUpRight aria-hidden className="size-[18px]" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <EntryConfirmation summary={selection} />
      </DialogContent>
    </Dialog>
  );
}
