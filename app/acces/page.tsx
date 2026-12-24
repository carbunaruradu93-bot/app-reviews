import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { I18nProvider } from "@/lib/i18n";
import { langFromAcceptLanguage } from "@/lib/lang";
import { prelaunchConfig } from "@/lib/prelaunch";
import { PREVIEW_COOKIE, verifyPreview } from "@/lib/preview-cookie";
import AccessForm from "./AccessForm";

// Intrarea cu PIN cât timp site-ul e închis (temporară: docs/LAUNCH_CHECKLIST.md §0)
export const metadata: Metadata = { title: "Preview access", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  const lang = langFromAcceptLanguage((await headers()).get("accept-language")) ?? "en";
  const open = await verifyPreview(prelaunchConfig().pin, (await cookies()).get(PREVIEW_COOKIE)?.value, Date.now());
  return (
    <I18nProvider initialLang={lang} scope="page">
      <script dangerouslySetInnerHTML={{ __html: `document.documentElement.lang=${JSON.stringify(lang)}` }} />
      <AccessForm open={open} />
    </I18nProvider>
  );
}
