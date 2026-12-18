import { headers } from "next/headers";
import { I18nProvider, LangToggle } from "@/lib/i18n";
import { langFromAcceptLanguage } from "@/lib/lang";
import ThemeToggle from "@/components/ThemeToggle";
import NotFound from "../../not-found";

// Slug necunoscut pe /r/*: aici bara globală e ascunsă și providerul din layout nu scrie <html lang>,
// deci pagina 404 are, ca pagina de recenzie, propriul provider + bară (EN/RO, temă) și limba din
// Accept-Language (altfel EN), aplicată pe <html lang> înainte de primul paint.
export default async function ReviewNotFound() {
  const lang = langFromAcceptLanguage((await headers()).get("accept-language")) ?? "en";
  return (
    <I18nProvider initialLang={lang} scope="page">
      <script dangerouslySetInnerHTML={{ __html: `document.documentElement.lang=${JSON.stringify(lang)}` }} />
      <header className="top">
        <div className="top-end"><ThemeToggle /><LangToggle /></div>
      </header>
      <NotFound />
    </I18nProvider>
  );
}
