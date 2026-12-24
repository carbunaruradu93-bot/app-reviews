// Pornește aplicația reală (`next dev`) cu un Supabase fals, local, și Chrome. Folosit de tests/e2e/*.test.mjs.
// Un singur `next dev` pe rând (scriu amândouă în .next): de aceea `npm run test:e2e` are --test-concurrency=1.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { startFakeSupabase } from "./fake-supabase.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const chrome = [process.env.CHROME_PATH, "/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
export const skip = chrome || process.env.CI ? false : "Chrome not found (set CHROME_PATH)";
export const SECRET = "e2e-secret-e2e-secret-e2e-secret";

// warm = paginile compilate dinainte, toate odată
export async function startApp({ env = {}, warm = [] } = {}) {
  const sb = await startFakeSupabase();
  const port = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: ROOT, stdio: "ignore", detached: true,
    env: { ...process.env, NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SUPABASE_URL: sb.url, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
      NOTIFY_WEBHOOK_SECRET: SECRET, NEXT_PUBLIC_TURNSTILE_SITE_KEY: "", TURNSTILE_SECRET_KEY: "", GOOGLE_OAUTH_CLIENT_ID: "", PRELAUNCH_GATE: "", ...env },
  });
  const gone = new Promise((ok) => server.once("exit", ok));
  let browser;
  const stop = async () => {
    await browser?.close();
    try { process.kill(-server.pid); } catch {}
    await gone; // următorul fișier de teste pornește alt `next dev` pe același .next
    await sb.close();
  };
  try {
    for (let i = 0; ; i++) {
      if (await fetch(`${base}/robots.txt`).then((r) => r.ok, () => false)) break;
      if (i > 240) throw new Error("next dev did not start");
      await new Promise((r) => setTimeout(r, 250));
    }
    browser = await chromium.launch({ executablePath: chrome });
    await Promise.all(warm.map((p) => fetch(base + p, { redirect: "manual" })));
  } catch (e) { await stop(); throw e; }
  return { base, sb, browser, stop };
}

// Serverul trimite pagina înaintea JavaScript-ului: așteptăm ca React să preia butoanele și, dacă o limbă e salvată,
// ca ea să fie aplicată (după hidratare). Altfel un clic sau o citire prea devreme ar pica pe o mașină încărcată.
export async function ready(page, lang) {
  await page.waitForFunction((l) => {
    const b = document.querySelector("main button, header button");
    return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps")) && (!l || document.documentElement.lang === l);
  }, lang ?? null);
}
export const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
