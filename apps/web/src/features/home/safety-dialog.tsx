import { ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function SafetyDialog() {
  const t = useTranslations("home");

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="link"
          className="min-h-11 px-0 text-xs text-muted-foreground has-[>svg]:px-0"
        >
          <ShieldCheck aria-hidden />
          {t("safety")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("safetyTitle")}</DialogTitle>
          <DialogDescription className="text-[15px] leading-relaxed">
            {t("safetyBody")}
          </DialogDescription>
        </DialogHeader>
        <p className="text-[15px] leading-relaxed text-muted-foreground">{t("origins.notice")}</p>
        <p className="text-[15px] leading-relaxed text-muted-foreground">{t("history")}</p>
        <p className="text-[15px] leading-relaxed text-muted-foreground">{t("recognition")}</p>
      </DialogContent>
    </Dialog>
  );
}
