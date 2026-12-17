"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";

// Deconectare: întâi pe server (șterge cookie-urile de sesiune și pe cel de resetare a parolei),
// apoi local în browser; la final navigare completă spre /login (fără cache-ul routerului).
export default function SignOutButton() {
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
    const { error } = await supabaseBrowser().auth.signOut({ scope: "local" }).catch((e) => ({ error: e }));
    if (!serverOk && error) { console.error("signout local", error); setBusy(false); setFailed(true); return; }
    window.location.assign("/login");
  }

  return (
    <>
      <button type="button" className="btn alt btn-sm signout-btn" onClick={signOut} disabled={busy} aria-busy={busy}>
        {busy ? t.signingOut : t.signOut}
      </button>
      {failed && <span role="alert" className="err signout-err">{t.signOutError}</span>}
    </>
  );
}
