import { getLocale, getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/wordmark";
import { currentSession, Unavailable } from "@/features/admin/access";
import { AdminForm } from "@/features/admin/admin-form";
import { returnDestination } from "@/features/admin/routes";
import { Preferences } from "@/features/home/preferences";
import { Link, redirect } from "@/i18n/navigation";

export default async function LoginPage({ searchParams }: PageProps<"/[locale]/admin/login">) {
  const returnTo = returnDestination((await searchParams).returnTo);
  const session = await currentSession();
  if (session === "authenticated") redirect({ locale: await getLocale(), href: returnTo });
  if (session === "unavailable") return <Unavailable />;
  const t = await getTranslations("admin");
  return (
    <main className="mx-auto max-w-5xl px-4 py-5 sm:px-8">
      <header className="flex items-center justify-between gap-3">
        <Link href="/"><Wordmark compact /></Link>
        <Preferences />
      </header>
      <section className="mx-auto mt-[12vh] max-w-sm rounded-xl border bg-card p-5 sm:p-8">
        <h1 className="mb-6 text-xl font-semibold">{t("title")}</h1>
        <AdminForm signedIn={false} returnTo={returnTo} />
      </section>
    </main>
  );
}
