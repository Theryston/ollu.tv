import { Globe, MessageSquareMore, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { EntryPanel } from "@/features/home/entry-panel";
import { Preferences } from "@/features/home/preferences";
import { SafetyDialog } from "@/features/home/safety-dialog";
import styles from "./home.module.css";

export async function generateMetadata() {
  const t = await getTranslations("home");
  return {
    title: `Ollu.tv — ${t("headline")} ${t("accent")}`,
    description: t("intro"),
  };
}

function Header() {
  const t = useTranslations("home");

  return (
    <header id="top" className="border-b border-divider">
      <div
        className={`${styles.wrap} flex min-h-[63px] items-center justify-between gap-1 min-[761px]:grid min-[761px]:min-h-[67px] min-[761px]:grid-cols-[1fr_auto_1fr]`}
      >
        <a
          href="#top"
          className="flex min-h-11 w-fit items-center gap-2 text-[25px] leading-none font-[760] tracking-[-.075em] max-[361px]:gap-1.5 max-[361px]:text-[22px]"
        >
          <svg
            aria-hidden
            width="30"
            height="25"
            viewBox="0 0 30 25"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            className="text-primary"
          >
            <path
              d="M2 15v-3a8.5 8.5 0 1 1 8.5 8.5H7.5A5.5 5.5 0 0 1 2 15Z"
              transform="rotate(-22 10.5 12.5)"
            />
            <path
              d="M11 15v-3a8.5 8.5 0 1 1 8.5 8.5h-3A5.5 5.5 0 0 1 11 15Z"
              transform="rotate(158 19.5 12.5)"
            />
          </svg>
          ollu.tv
        </a>
        <nav
          aria-label={t("navigation")}
          className="hidden items-center gap-[26px] text-[13px] font-[550] text-muted-foreground min-[761px]:flex"
        >
          <a className="py-3 hover:text-foreground" href="#how">
            {t("how")}
          </a>
          <a className="py-3 hover:text-foreground" href="#entry">
            {t("start")}
          </a>
        </nav>
        <div className="justify-self-end">
          <Preferences />
        </div>
      </div>
    </header>
  );
}

const steps = [
  { title: "roomStep", description: "roomDescription", icon: Globe },
  { title: "guest", description: "guestDescription", icon: MessageSquareMore },
  { title: "controlStep", description: "controlDescription", icon: ShieldCheck },
] as const;

function HowItWorks() {
  const t = useTranslations("home");

  return (
    <section
      id="how"
      aria-label={t("how")}
      className="mt-4 mb-9 grid divide-y divide-divider rounded-lg border border-divider min-[761px]:mt-6 min-[761px]:mb-[60px] min-[761px]:grid-cols-3 min-[761px]:divide-x min-[761px]:divide-y-0"
    >
      {steps.map(({ title, description, icon: Icon }) => (
        <article
          key={title}
          className="flex items-start gap-2.5 px-3.5 py-3 min-[761px]:px-4 min-[761px]:py-[17px]"
        >
          <Icon
            aria-hidden
            strokeWidth={1.6}
            className="mt-0.5 size-[18px] shrink-0 text-primary"
          />
          <div>
            <h2 className="text-[13px] font-[630]">{t(title)}</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t(description)}</p>
          </div>
        </article>
      ))}
    </section>
  );
}

export default function Home() {
  const t = useTranslations("home");

  return (
    <div className={styles.home}>
      <Header />
      <main className={styles.wrap}>
        <div className={styles.hero}>
          <h1>
            {t("headline")} <span>{t("accent")}</span>
          </h1>
          <p>{t("intro")}</p>
        </div>
        <EntryPanel />
        <HowItWorks />
      </main>
      <footer
        className={`${styles.wrap} mt-auto flex flex-wrap items-center justify-between gap-x-4 border-t border-divider py-3 text-xs text-muted-foreground`}
      >
        <a className="py-3 font-semibold hover:text-foreground" href="#top">
          ollu.tv
        </a>
        {process.env.NEXT_PUBLIC_IPINFO_ATTRIBUTION === "true" && (
          <a
            className="order-last w-full pb-2 underline underline-offset-4 sm:order-none sm:w-auto sm:pb-0"
            href="https://ipinfo.io/"
          >
            {t("attribution")}
          </a>
        )}
        <SafetyDialog />
      </footer>
    </div>
  );
}
