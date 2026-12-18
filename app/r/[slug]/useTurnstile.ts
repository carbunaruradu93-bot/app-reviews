"use client";
import { useCallback, useEffect, useRef } from "react";

// Widgetul Cloudflare Turnstile pentru pagina clientului (doar dacă NEXT_PUBLIC_TURNSTILE_SITE_KEY e setat).
// Mod „interaction-only”: invizibil pentru aproape toți vizitatorii; apare doar dacă Cloudflare cere o
// confirmare. Tokenul se pregătește la încărcarea paginii, ca prima atingere pe stele să nu aștepte.

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: TurnstileApi } }

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null;
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const WAIT_MS = 20_000;

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loading = null; reject(new Error("turnstile_load")); };
    document.head.appendChild(s);
  });
  return loading;
}

export function useTurnstile() {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<{ id: string | null; token: string | null; waiters: ((t: string | null) => void)[] }>(
    { id: null, token: null, waiters: [] });

  // Un token nou merge la cererea care îl așteaptă; altfel rămâne pregătit pentru următoarea
  const give = (t: string | null) => {
    const w = st.current.waiters.shift();
    if (w) w(t);
    else st.current.token = t;
  };

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    let alive = true;
    const state = st.current; // același obiect pe toată durata hookului
    loadScript().then(() => {
      if (!alive || !box.current || !window.turnstile) return;
      state.id = window.turnstile.render(box.current, {
        sitekey: TURNSTILE_SITE_KEY,
        action: "feedback",
        appearance: "interaction-only",
        callback: (t: string) => give(t),
        "expired-callback": () => { state.token = null; },
        "error-callback": () => { state.token = null; give(null); },
      });
    }).catch(() => give(null));
    return () => {
      alive = false;
      const id = state.id;
      state.id = null;
      if (id) window.turnstile?.remove(id);
    };
  }, []);

  // Tokenul (de unică folosință) pentru o cerere; null fără Turnstile sau dacă nu vine la timp
  const token = useCallback((): Promise<string | null> => new Promise((resolve) => {
    if (!TURNSTILE_SITE_KEY) return resolve(null);
    const s = st.current;
    if (s.token) { const t = s.token; s.token = null; return resolve(t); }
    const done = (t: string | null) => { clearTimeout(timer); resolve(t); };
    const timer = setTimeout(() => { s.waiters = s.waiters.filter((w) => w !== done); resolve(null); }, WAIT_MS);
    s.waiters.push(done);
    // Widgetul e deja randat, dar tokenul a fost folosit sau a expirat: cerem unul nou
    if (s.id && window.turnstile) window.turnstile.reset(s.id);
  }), []);

  return { box, token, enabled: !!TURNSTILE_SITE_KEY };
}
