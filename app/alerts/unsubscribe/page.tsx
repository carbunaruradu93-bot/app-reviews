import type { Metadata } from "next";
import { headers } from "next/headers";
import { muteKey, verifyMuteToken } from "@/lib/alert-mute";
import { I18nProvider } from "@/lib/i18n";
import { isLang, langFromAcceptLanguage } from "@/lib/lang";
import MuteClient, { type MuteState } from "./MuteClient";

export const metadata: Metadata = { title: "Feedback alerts", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

// Linkul „Oprește alertele” din emailul de alertă. Deschiderea paginii nu schimbă nimic (scannerele de linkuri o
// deschid și ele): alertele se opresc abia la apăsarea butonului (POST /api/alerts/unsubscribe).
// Limba: cea din link (a emailului), altfel a browserului; provider propriu, ca pe /r/[slug].
export default async function Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const token = one(sp.token);
  const status = one(sp.status);
  const linkLang = one(sp.lang);
  const lang = isLang(linkLang) ? linkLang : langFromAcceptLanguage((await headers()).get("accept-language")) ?? "en";
  const valid = !!verifyMuteToken(muteKey(process.env), token);
  const state: MuteState = status === "done" ? "done" : !valid ? "invalid" : status === "busy" || status === "error" ? "error" : "ask";
  return (
    <I18nProvider initialLang={lang} scope="page">
      <script dangerouslySetInnerHTML={{ __html: `document.documentElement.lang=${JSON.stringify(lang)}` }} />
      <MuteClient state={state} token={valid ? token : null} />
    </I18nProvider>
  );
}
