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
import { issueTrackTicket } from "@/lib/track-ticket-server";
import RatingFlow from "./RatingFlow";
import Unavailable from "./Unavailable";

type Params = { params: Promise<{ slug: string }> };

type Biz = { name: string; google_review_url: string | null; logo_url: string | null; default_lang: string | null };

// O singură cerere per randare, folosită și de metadate și de pagină.
// failed = baza de date nu a răspuns (eroare / rețea): pagina arată „indisponibil temporar”, nu 404,
// fiindcă un cod QR printat e valid. În log doar codul erorii (fără date ale vizitatorului).
const getBusiness = cache(async (slug: string): Promise<{ biz: Biz | null; failed: boolean }> => {
  try {
    const sb = await supabaseServer();
    const { data, error } = await sb.rpc("public_business", { p_slug: slug });
    if (error) {
      console.error("r: public_business failed", error.code || "network");
      return { biz: null, failed: true };
    }
    return { biz: (data?.[0] as Biz | undefined) ?? null, failed: false };
  } catch (e) {
    console.error("r: public_business threw", e instanceof Error ? e.name : "unknown");
    return { biz: null, failed: true };
  }
});

// Previzualizarea linkului (WhatsApp, SMS) e pentru clientul afacerii, nu reclama e-Kudos pentru proprietari.
// Texte pe server: dicționarele din lib/i18n.tsx sunt într-un modul de client.
const SHARE_TEXT: Record<Lang, (name: string) => string> = {
  en: (name) => `Rate your visit to ${name}. It takes 10 seconds.`,
  ro: (name) => `Spune-ne cum a fost vizita ta la ${name}. Durează 10 secunde.`,
};

// Numele afacerii primul; pagina clientului nu se indexează (link privat, primit prin QR)
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const { biz } = await getBusiness(slug);
  const robots = { index: false, follow: false };
  if (!biz) return { robots };
  const title = biz.name;
  const description = SHARE_TEXT[await pageLang(biz.default_lang)](title);
  return {
    title, description, robots,
    openGraph: { siteName: APP_NAME, title: `${title} · ${APP_NAME}`, description, type: "website" },
    twitter: { card: "summary_large_image", title: `${title} · ${APP_NAME}`, description },
  };
}

// Doar linkuri https:// către Google ajung pe pagina clientului (migrarea 011 le impune și în DB);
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
  const { biz, failed } = await getBusiness(slug);
  if (failed) {
    // Next 15 (App Router) nu poate trimite 503 dintr-o pagină: răspunsul e 200, dar dinamic
    // (Cache-Control no-store) și cu noindex (next.config.ts), deci nu e păstrat în cache și nici indexat.
    const lang = await pageLang(null);
    return (
      <I18nProvider initialLang={lang} scope="page">
        <script dangerouslySetInnerHTML={{ __html: `document.documentElement.lang=${JSON.stringify(lang)}` }} />
        <header className="top">
          <div className="top-end"><ThemeToggle /><LangToggle /></div>
        </header>
        <Unavailable />
      </I18nProvider>
    );
  }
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
      {/* trackTicket: bilet semnat pentru /api/track (SEC-002), legat de slug, valabil 2 h, fără date despre vizitator */}
      <RatingFlow slug={slug} name={biz.name} googleUrl={safeGoogleUrl(biz.google_review_url)} logoUrl={biz.logo_url ?? null}
        trackTicket={issueTrackTicket(slug)} />
    </I18nProvider>
  );
}
