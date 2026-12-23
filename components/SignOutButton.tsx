"use client";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";

// Deconectare: întâi pe server (șterge cookie-urile de sesiune și pe cel de resetare a parolei),
// apoi local în browser (supabase.auth.signOut); la final navigare completă (fără cache-ul routerului)
// spre `redirectTo`: /login din panou, / de pe site-ul public. variant="link" = stilul linkurilor din subsol.
export default function SignOutButton({ redirectTo = "/login", variant = "button" }: {
  redirectTo?: string; variant?: "button" | "link";
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    if (busy) return;
    setBusy(true); setFailed(false);
    let serverOk = false;
    try {
      const res = await fetch("/auth/signout", { method: "POST" });
      serverOk = res.ok;
    } catch (e) { console.error("signout", e); }
    // Importat abia la clic: butonul stă în TopBar (layout), deci altfel supabase-js (~68 KB) ajungea pe orice
    // pagină, inclusiv pe /r/<slug>
    const { error } = await import("@/lib/supabase/client")
      .then(({ supabaseBrowser }) => supabaseBrowser().auth.signOut({ scope: "local" })).catch((e) => ({ error: e }));
    if (!serverOk && error) { console.error("signout local", error); setBusy(false); setFailed(true); return; }
    window.location.assign(redirectTo);
  }

  return (
    <>
      <button type="button" className={variant === "link" ? "footer-signout" : "btn alt btn-sm signout-btn"}
        onClick={signOut} disabled={busy} aria-busy={busy}>
        {busy ? t.signingOut : t.signOut}
      </button>
      {failed && <span role="alert" className="err signout-err">{t.signOutError}</span>}
    </>
  );
}
