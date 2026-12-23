"use client";

import { LoadingRows, Skeleton } from "@/components/ui/skeleton";
import {
  reportReasonSchema,
  type ReportConversation, type ReportReason,
} from "@ollu/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Flag } from "lucide-react";
import { useLocale, useNow, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { countryName } from "@/features/presence/location-name";
import { ApiError } from "@/lib/api";
import { submitReport, useReportConversations } from "./queries";

function Encounter({ row }: { row: ReportConversation }) {
  const locale = useLocale();
  const mode = useTranslations("home.modes");
  const t = useTranslations("reports");
  const now = useNow({ updateInterval: row.endedAt === null ? 1_000 : undefined });
  const seconds = Math.max(0, Math.floor(((row.endedAt ?? now.getTime()) - row.startedAt) / 1000));
  const location = row.partner
    ? [row.partner.city, countryName(row.partner.country, locale)].filter(Boolean).join(", ")
    : t("unavailable");
  return (
    <RadioGroupItem value={row.conversationId} className="group justify-between text-left">
      <span className="grid gap-1 wrap-anywhere">
        <span className="font-semibold">{location} · {mode(row.mode)}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {row.endedAt === null && t("current") + " · "}
          {new Date(row.startedAt).toLocaleTimeString(locale)} · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </span>
      </span>
      <Check aria-hidden className="invisible size-4 shrink-0 text-primary group-data-[state=checked]:visible" />
    </RadioGroupItem>
  );
}

type ReportProps = {
  open: boolean;
  controls?: (node: HTMLDivElement | null) => void;
  onOpenChange: (open: boolean) => void;
  children?: ReactNode;
};

function ReportForm() {
  const t = useTranslations("reports");
  const common = useTranslations("common");
  const list = useReportConversations();
  const cache = useQueryClient();
  const [selected, select] = useState<ReportConversation>();
  const [reason, choose] = useState<ReportReason>();
  const [comment, write] = useState("");
  const save = useMutation(submitReport(cache));
  const expired = save.error instanceof ApiError && save.error.status === 410;
  const rows = list.data ?? [];
  // A lost response can remove a saved row from the next refresh. Keep it available for a safe retry.
  const choices = selected && !rows.some((row) => row.conversationId === selected.conversationId)
    ? [...rows, selected] : rows;
  if (save.isSuccess) return (
    <>
      <p role="status" className="font-medium text-primary">{t("success")}</p>
      <DialogClose asChild><Button className="min-h-11">{common("close")}</Button></DialogClose>
    </>
  );
  if (!choices.length) {
    if (list.isError) return <Button variant="outline" onClick={() => void list.refetch()}>{t("retry")}</Button>;
    return list.isPending ? <LoadingRows label={t("loading")} /> : <p role="status">{t("empty")}</p>;
  }

  return (
    <form className="grid min-w-0 gap-4 text-sm" onSubmit={(event) => {
      event.preventDefault();
      if (selected && reason && !save.isPending && !expired) {
        save.mutate({ conversationId: selected.conversationId, reason, comment });
      }
    }}>
      <RadioGroup aria-label={t("choose")} required value={selected?.conversationId ?? ""}
        className="max-h-44 gap-1.5 overflow-auto p-1" disabled={save.isPending}
        onValueChange={(id) => {
          save.reset();
          select(choices.find((item) => item.conversationId === id));
        }}>
        {choices.map((row) => <Encounter key={row.conversationId} row={row} />)}
      </RadioGroup>
      <div className="grid min-w-0 gap-1.5">
        <span className="font-medium">{t("reason")}</span>
        <Select required value={reason ?? ""} disabled={save.isPending}
          onValueChange={(value) => choose(reportReasonSchema.parse(value))}>
          <SelectTrigger aria-label={t("reason")} className="min-h-11 w-full text-left whitespace-normal data-[size=default]:h-auto">
            <SelectValue placeholder={t("select")} />
          </SelectTrigger>
          <SelectContent position="popper" className="w-(--radix-select-trigger-width)">
            {reportReasonSchema.options.map((key) => <SelectItem key={key} value={key}>{t(`reasons.${key}`)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <label className="grid min-w-0 gap-1.5 font-medium">
        {t("comment")}
        <Textarea className="max-h-32 font-normal" value={comment} maxLength={2_000}
          disabled={save.isPending} onChange={(event) => write(event.target.value)} />
      </label>
      {save.isError && <p className="text-destructive" role="alert">{expired ? t("expired") : t("failed")}</p>}
      <Button type="submit" className="min-h-11" disabled={!selected || !reason || save.isPending || expired}>
        {save.isPending ? <Skeleton label={t("saving")} className="h-4 w-24 bg-current/20" /> : t("submit")}
      </Button>
    </form>
  );
}

export function ReportDialog({ open, onOpenChange, controls, children }: ReportProps) {
  const t = useTranslations("reports");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-cols-1" onCloseAutoFocus={(event) => {
        const fallback = document.querySelector<HTMLButtonElement>("[data-report]:not([inert] *)") ??
          document.querySelector<HTMLButtonElement>("[data-start]:not([inert] *)");
        if (fallback) {
          event.preventDefault();
          fallback.focus({ preventScroll: true });
        }
      }}>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("window")}</DialogDescription>
          {children}
        </DialogHeader>
        <div className="empty:hidden" ref={controls} />
        <ReportForm />
      </DialogContent>
    </Dialog>
  );
}

export function RecentReportButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("reports");
  const list = useReportConversations();
  if (list.isError && !list.data?.length) return (
    <Button variant="ghost" className="h-auto min-h-11 whitespace-normal" onClick={() => void list.refetch()}>
      {t("retry")}
    </Button>
  );
  if (!list.data?.some((row) => row.endedAt !== null)) return null;
  return (
    <Button data-report variant="ghost" className="h-auto min-h-11 whitespace-normal" onClick={onClick}>
      <Flag aria-hidden /> {t("recent")}
    </Button>
  );
}
