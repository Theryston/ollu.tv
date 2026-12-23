"use client";

import { Flag, Scale, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { Preferences } from "@/features/home/preferences";
import { Link, usePathname } from "@/i18n/navigation";
import { AdminForm } from "./admin-form";

export function AdminHeader() {
  const t = useTranslations("admin");
  const pathname = usePathname();
  const section = pathname === "/admin/appeals" ? "appeals" : pathname.startsWith("/admin/reports") ? "reports" : "visitors";

  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 py-3 max-[361px]:px-3 sm:px-8">
        <Link href="/"><Wordmark compact /></Link>
        <nav aria-label={t("moderation")} className="order-last flex w-full gap-1 border-t border-divider pt-2 md:order-none md:mr-auto md:ml-6 md:w-auto md:border-t-0 md:pt-0">
          {([["visitors", Users], ["reports", Flag], ["appeals", Scale]] as const).map(([key, Icon]) => (
            <Button asChild key={key} variant="ghost" aria-current={section === key ? "page" : undefined}
              className="h-11 min-w-0 flex-1 max-sm:gap-1 max-sm:px-1 max-sm:text-xs max-[380px]:[&_svg]:hidden text-muted-foreground aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-primary md:px-4">
              <Link prefetch={false} href={`/admin/${key}`}><Icon aria-hidden />{t(key)}</Link>
            </Button>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:gap-4">
          <Preferences />
          <AdminForm signedIn />
        </div>
      </div>
    </header>
  );
}
