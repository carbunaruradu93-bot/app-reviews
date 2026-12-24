import type { Metadata } from "next";
import { headers } from "next/headers";
import { I18nProvider } from "@/lib/i18n";
import { langFromAcceptLanguage, type Lang } from "@/lib/lang";
import { launchDate, prelaunchConfig } from "@/lib/prelaunch";
import { APP_NAME } from "@/lib/site-config";
import Launch from "./Launch";

// Pagina de dinaintea lansării: middleware.ts o arată la orice adresă cât timp poarta e activă (lib/prelaunch.ts).
// Temporară: docs/LAUNCH_CHECKLIST.md §0. Dinamică, ca să nu rămână în cache-ul CDN după LAUNCH_AT.
export const dynamic = "force-dynamic";

const pageLang = async (): Promise<Lang> => langFromAcceptLanguage((await headers()).get("accept-language")) ?? "en";

// Texte pe server: dicționarele din lib/i18n.tsx sunt într-un modul de client (ca pe /r/[slug])
const SHARE: Record<Lang, { title: string; description: (date: string) => string }> = {
  en: { title: "Getting ready to launch", description: (d) => `Give every customer a say. We start on ${d}.` },
  ro: { title: "Ne pregătim de lansare", description: (d) => `Dă cuvântul fiecărui client. Începem pe ${d}.` },
};

export async function generateMetadata(): Promise<Metadata> {
  const lang = await pageLang();
  const d = launchDate(prelaunchConfig().launchAt, lang);
  const title = `${APP_NAME} · ${SHARE[lang].title}`;
  const description = SHARE[lang].description(lang === "en" ? `${d.label}, ${d.year}` : `${d.label} ${d.year}`);
  // openGraph dintr-o pagină înlocuiește imaginea moștenită din app/opengraph-image.tsx, deci o numim aici
  const images = [{ url: "/opengraph-image", width: 1200, height: 630, alt: APP_NAME }];
  return {
    title: { absolute: title }, description,
    alternates: { canonical: "/" },
    openGraph: { siteName: APP_NAME, title, description, type: "website", url: "/", locale: lang === "ro" ? "ro_RO" : "en_US", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function Page() {
  const { launchAt, mode } = prelaunchConfig();
  const lang = await pageLang();
  return (
    <I18nProvider initialLang={lang} scope="page">
      <script dangerouslySetInnerHTML={{ __html: `document.documentElement.lang=${JSON.stringify(lang)}` }} />
      {/* Ora și datele vin de pe server: prima randare din browser e identică (fără diferențe la hidratare) */}
      <Launch launchAt={launchAt} serverNow={Date.now()} opens={mode !== "on"}
        dates={{ en: launchDate(launchAt, "en"), ro: launchDate(launchAt, "ro") }} />
    </I18nProvider>
  );
}
