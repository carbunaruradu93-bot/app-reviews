// Limba e-mailului de alertă (app/api/notify). Fără importuri (testat direct din tests/*.test.mjs).
// 1) limba panoului aleasă de proprietar (user_metadata.lang, salvată de app/dashboard/OwnerLangSync.tsx);
// 2) altfel limba fixată pentru pagina clientului (businesses.default_lang), dacă e EN / RO;
// 3) altfel RO (aplicația e pentru afaceri locale din România).
export type AlertLanguage = "en" | "ro";
const ok = (v: unknown): v is AlertLanguage => v === "en" || v === "ro";

export function alertLang(ownerLang: unknown, pageLang: unknown): AlertLanguage {
  if (ok(ownerLang)) return ownerLang;
  if (ok(pageLang)) return pageLang;
  return "ro";
}
