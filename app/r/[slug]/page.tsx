import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { APP_NAME } from "@/lib/site-config";
import { I18nProvider, LangToggle } from "@/lib/i18n";
import { isLang, langFromAcceptLanguage, type Lang } from "@/lib/lang";
import ThemeToggle from "@/components/ThemeToggle";
import { isGoogleReviewUrl } from "@/lib/google-review-url";
import RatingFlow from "./RatingFlow";

type Params = { params: Promise<{ slug: string }> };

// O singură cerere per randare, folosită și de metadate și de pagină
const getBusiness = cache(async (slug: string) => {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("public_business", { p_slug: slug });
  return data?.[0] ?? null;
});

// Numele afacerii primul; pagina clientului nu se indexează (link privat, primit prin QR)
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const biz = await getBusiness(slug);
  const robots = { index: false, follow: false };
  if (!biz) return { robots };
  const title = biz.name as string;
  return {
    title, robots,
    openGraph: { siteName: APP_NAME, title: `${title} · ${APP_NAME}` },
    twitter: { card: "summary_large_image", title: `${title} · ${APP_NAME}` },
  };
}

// Doar linkuri https:// către Google ajung pe pagina clientului (migrarea 009 le impune și în DB);
// orice altă valoare veche (alt site, http:, data:, javascript:) e tratată ca „fără link”.
function safeGoogleUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && isGoogleReviewUrl(raw.trim()) ? u.toString() : null;
  } catch {
    return null;
  }
}

// Limba primei randări: cea aleasă de afacere (migrarea 007), altfel limba browserului, altfel EN.
// Vizitatorul poate schimba oricând din EN/RO; alegerea lui salvată are prioritate după montare.
async function pageLang(bizLang: unknown): Promise<Lang> {
  if (isLang(bizLang)) return bizLang;
  return langFromAcceptLanguage((await headers()).get("accept-language")) ?? "en";
}

export default async function Page({ params }: Params) {
  const { slug } = await params;
  const biz = await getBusiness(slug);
  if (!biz) notFound();
  const lang = await pageLang(biz.default_lang);
  return (
    // Provider propriu: HTML-ul vine direct în limba potrivită (fără „flash” de engleză). Bara globală
    // (TopBar) e ascunsă pe /r/*, iar aceasta folosește contextul paginii pentru EN/RO și temă.
    <I18nProvider initialLang={lang} scope="page">
      {/* <html lang> vine din layout (EN); îl corectăm înainte de primul paint, pentru cititoare de ecran
          și traducerea automată a browserului. `lang` e doar "en" sau "ro". */}
      <script dangerouslySetInnerHTML={{ __html: `document.documentElement.lang=${JSON.stringify(lang)}` }} />
      <header className="top">
        <div className="top-end"><ThemeToggle /><LangToggle /></div>
      </header>
      <RatingFlow slug={slug} name={biz.name} googleUrl={safeGoogleUrl(biz.google_review_url)} logoUrl={biz.logo_url ?? null} />
    </I18nProvider>
  );
}
