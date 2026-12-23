import { useTranslations } from "next-intl";
import { useCallback, useSyncExternalStore } from "react";

export function useRetryMessage(retryAt?: number) {
  const t = useTranslations("common");
  const subscribe = useCallback((notify: () => void) => {
    if (!retryAt || retryAt <= Date.now()) return () => {};
    const timer = setInterval(() => {
      if (Date.now() >= retryAt) clearInterval(timer);
      notify();
    }, 1_000);
    return () => clearInterval(timer);
  }, [retryAt]);
  // Read the clock on the first announcement, even if the form has been open for minutes.
  const seconds = useSyncExternalStore(
    subscribe,
    () => retryAt ? Math.max(0, Math.ceil((retryAt - Date.now()) / 1_000)) : 0,
    () => 0,
  );
  if (!retryAt) return;
  return seconds > 0 ? t("rateLimited", { seconds }) : t("retryNow");
}
