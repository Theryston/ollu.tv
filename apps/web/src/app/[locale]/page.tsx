import { useTranslations } from "next-intl";

export default function Home() {
  const t = useTranslations("home");

  return (
    <main className="p-4">
      <h1>{t("welcome")}</h1>
    </main>
  );
}
