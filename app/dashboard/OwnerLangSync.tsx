"use client";
import { useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { supabaseBrowser } from "@/lib/supabase/client";

// Limba panoului (EN/RO) se salvează în user_metadata.lang al proprietarului, ca e-mailurile de
// alertă (app/api/notify) să vină în limba în care lucrează el, nu în limba paginii clientului.
// Scrie doar după ce alegerea salvată din localStorage a fost aplicată (`ready`) și doar dacă diferă;
// o pauză scurtă adună comutările rapide EN ↔ RO într-o singură cerere. Nimic vizibil.
const DEBOUNCE_MS = 1200;

export default function OwnerLangSync() {
  const { lang, ready } = useI18n();
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const sb = supabaseBrowser();
        const { data } = await sb.auth.getSession(); // local (cookie), fără cerere de rețea
        const user = data.session?.user;
        if (cancelled || !user || user.user_metadata?.lang === lang) return;
        const { error } = await sb.auth.updateUser({ data: { lang } });
        if (error) console.warn("owner lang not saved", error.code ?? error.status);
      } catch {
        // doar preferința e-mailului; panoul merge oricum
      }
    }, DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [lang, ready]);
  return null;
}
