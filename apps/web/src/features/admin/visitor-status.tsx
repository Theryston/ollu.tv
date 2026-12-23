import type { AdminVisitor } from "@ollu/contracts";
import { Ban, CheckCircle } from "lucide-react";
import { useTranslations } from "next-intl";

export function Status({ guest }: { guest: AdminVisitor }) {
  const t = useTranslations("admin");
  const Icon = guest.banned ? Ban : CheckCircle;
  return (
    <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium ${guest.banned ? "bg-destructive/10 text-destructive" : "bg-accent text-primary"}`}>
      <Icon aria-hidden className="size-3.5" />{t(guest.banned ? "restricted" : "clear")}
    </span>
  );
}
