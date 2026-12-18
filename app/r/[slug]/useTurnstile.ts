"use client";
import { useCallback, useEffect, useRef } from "react";
import { TURNSTILE_ACTION } from "@/lib/turnstile-check";

// Widgetul Cloudflare Turnstile pentru pagina clientului (doar dacă NEXT_PUBLIC_TURNSTILE_SITE_KEY e setat).
// Mod „interaction-only”: invizibil pentru aproape toți vizitatorii; apare doar dacă Cloudflare cere o
// confirmare. Tokenul se pregătește la încărcarea paginii, ca prima atingere pe stele să nu aștepte.
//
// Eșecuri: dacă scriptul nu se încarcă (rețea slabă, blocat), îl reîncercăm la următoarea cerere de
// token. Un token care nu vine în WAIT_MS întoarce null (apelantul arată o eroare cu „Încearcă din nou”),
// în loc să lase vizitatorul ~40 s pe „Se salvează…”. Cât timp Cloudflare arată o verificare vizibilă,
// nu expirăm (omul o rezolvă), până la INTERACTIVE_MAX_MS.

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: TurnstileApi } }

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null;
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const WAIT_MS = 8_000;
const INTERACTIVE_MAX_MS = 120_000;
const SCRIPT_TIMEOUT_MS = 10_000;

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    // Fără răspuns (nici load, nici error): nu rămânem blocați; următoarea încercare pornește din nou
    const fail = () => { clearTimeout(timer); s.remove(); loading = null; reject(new Error("turnstile_load")); };
    const timer = setTimeout(fail, SCRIPT_TIMEOUT_MS);
    s.onload = () => { clearTimeout(timer); resolve(); };
    s.onerror = fail;
    document.head.appendChild(s);
  });
  return loading;
}

type State = {
  id: string | null;
  token: string | null;
  waiters: ((t: string | null) => void)[];
  interactive: boolean;
  solving: boolean; // widgetul lucrează deja la un token (randare, reset sau reîmprospătare automată)
  alive: boolean;
};

export function useTurnstile({ onInteractive }: { onInteractive?: (on: boolean) => void } = {}) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<State>({ id: null, token: null, waiters: [], interactive: false, solving: false, alive: false });
  const onInteractiveRef = useRef(onInteractive);
  useEffect(() => { onInteractiveRef.current = onInteractive; });

  // Un token nou merge la cererea care îl așteaptă; altfel rămâne pregătit pentru următoarea
  const give = useCallback((t: string | null) => {
    const w = st.current.waiters.shift();
    if (w) w(t);
    else st.current.token = t;
  }, []);
  // Eșec: toate cererile care așteaptă primesc null
  const failAll = useCallback(() => {
    const s = st.current;
    s.token = null;
    const ws = s.waiters.splice(0);
    ws.forEach((w) => w(null));
  }, []);
  const setInteractive = useCallback((on: boolean) => {
    st.current.interactive = on;
    onInteractiveRef.current?.(on);
  }, []);

  // Încarcă scriptul (la nevoie din nou) și randează widgetul o singură dată
  const ensureWidget = useCallback(async (): Promise<boolean> => {
    const s = st.current;
    if (s.id) return true;
    try { await loadScript(); } catch { return false; }
    if (!s.alive || s.id || !box.current || !window.turnstile) return !!s.id;
    try {
      s.solving = true;
      s.id = window.turnstile.render(box.current, {
        sitekey: TURNSTILE_SITE_KEY,
        action: TURNSTILE_ACTION,
        appearance: "interaction-only",
        callback: (t: string) => { s.solving = false; setInteractive(false); give(t); },
        // Expirat: widgetul cere singur unul nou (refresh-expired: auto)
        "expired-callback": () => { s.token = null; s.solving = true; },
        "error-callback": () => { s.solving = false; setInteractive(false); failAll(); },
        "unsupported-callback": () => { s.solving = false; setInteractive(false); failAll(); },
        "timeout-callback": () => { s.solving = false; setInteractive(false); failAll(); },
        "before-interactive-callback": () => setInteractive(true),
        "after-interactive-callback": () => setInteractive(false),
      });
      return true;
    } catch (e) {
      s.solving = false;
      console.error("turnstile render", e);
      return false;
    }
  }, [give, failAll, setInteractive]);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    const state = st.current; // același obiect pe toată durata hookului
    state.alive = true;
    ensureWidget();
    return () => {
      state.alive = false;
      const id = state.id;
      state.id = null;
      if (id) window.turnstile?.remove(id);
      failAll();
    };
  }, [ensureWidget, failAll]);

  // Tokenul (de unică folosință) pentru o cerere; null fără Turnstile sau dacă nu vine la timp
  const token = useCallback(async (): Promise<string | null> => {
    if (!TURNSTILE_SITE_KEY) return null;
    const s = st.current;
    if (s.token) { const t = s.token; s.token = null; return t; }
    // Scriptul nu s-a încărcat la deschiderea paginii: încercăm din nou acum
    if (!(await ensureWidget())) return null;
    if (s.token) { const t = s.token; s.token = null; return t; }
    return new Promise<string | null>((resolve) => {
      const started = Date.now();
      let timer: ReturnType<typeof setTimeout>;
      const done = (t: string | null) => { clearTimeout(timer); resolve(t); };
      const arm = (ms: number) => {
        timer = setTimeout(() => {
          // O verificare vizibilă în curs: omul are nevoie de timp, mai așteptăm
          if (s.interactive && Date.now() - started < INTERACTIVE_MAX_MS) return arm(WAIT_MS);
          s.waiters = s.waiters.filter((w) => w !== done);
          resolve(null);
        }, ms);
      };
      arm(WAIT_MS);
      s.waiters.push(done);
      // Tokenul a fost folosit sau verificarea anterioară a eșuat: cerem unul nou. Dacă widgetul
      // lucrează deja la unul (abia randat / reîmprospătare), doar așteptăm, fără să-l repornim.
      if (!s.solving && s.id && window.turnstile) {
        s.solving = true;
        try { window.turnstile.reset(s.id); } catch { s.solving = false; }
      }
    });
  }, [ensureWidget]);

  // Există deja un token pregătit (fără așteptare)?
  const ready = useCallback(() => !TURNSTILE_SITE_KEY || !!st.current.token, []);

  return { box, token, ready, enabled: !!TURNSTILE_SITE_KEY };
}
