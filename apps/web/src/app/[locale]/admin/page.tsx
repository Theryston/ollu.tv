import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { directory } from "@/features/admin/routes";

export default async function AdminPage() {
  redirect({ locale: await getLocale(), href: directory });
}
