import { ReportQueue } from "@/features/admin/report-queue";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { ThemeMenu } from "@/components/theme-menu";
import { Wordmark } from "@/components/wordmark";
import { AdminForm } from "@/features/admin/admin-form";
import { Link } from "@/i18n/navigation";
import { adminSession } from "@/features/admin/queries";
import { Button } from "@/components/ui/button";

export const metadata = { robots: { index: false, follow: false } };

export default async function AdminPage() {
  const t = await getTranslations("admin");
  const session = await adminSession((await cookies()).get("ollu.admin")?.value);
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-8">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" className="rounded-md focus-visible:outline-ring"><Wordmark /></Link>
        <ThemeMenu />
      </header>
      {session === "unavailable" ? (
        <form method="get" className="mx-auto mt-[12vh] grid max-w-sm gap-4 rounded-xl border bg-card p-5 sm:p-8">
          <p role="alert" className="text-destructive">{t("failure")}</p>
          <Button type="submit" className="h-11">{t("retry")}</Button>
        </form>
      ) : session === "authenticated" ? (
        <section className="mt-10 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold">{t("reports")}</h1>
            <AdminForm signedIn />
          </div>
          <ReportQueue />
        </section>
      ) : (
        <section className="mx-auto mt-[12vh] max-w-sm rounded-xl border bg-card p-5 sm:p-8">
          <h1 className="mb-6 text-xl font-semibold">{t("title")}</h1>
          <AdminForm signedIn={false} />
        </section>
      )}
    </main>
  );
}
