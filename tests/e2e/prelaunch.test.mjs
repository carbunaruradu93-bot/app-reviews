// Poarta de dinaintea lansării în browser: /lansare, /acces, PIN-ul. Aplicația pornește cu PRELAUNCH_GATE=auto. npm run test:e2e
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { skip, startApp, ready, overflow } from "./app-server.mjs";

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const PIN = "482913";
const LAUNCH_AT = "2099-01-05T09:00:00+02:00"; // departe: testele rămân valabile și după lansarea reală
const DAY = 86_400_000;
let base, sb, browser, stop;

before(async () => {
  if (skip) return;
  ({ base, sb, browser, stop } = await startApp({ env: { PRELAUNCH_GATE: "auto", PREVIEW_PIN: PIN, LAUNCH_AT, PRELAUNCH_ALLOW_PUBLIC_R: "" },
    warm: ["/lansare", "/acces", "/privacy", "/api/preview/unlock", "/api/preview/lock"] }));
  base = base.replace("127.0.0.1", "localhost"); // Next scrie „localhost” în redirecturile din middleware: aceeași gazdă, aceleași cookie-uri
}, { timeout: 120_000 });
after(() => stop?.());

// Context curat; la final nicio eroare în consolă (hidratare, manifest, CSP) și nicio cerere spre Supabase din browser
async function open(path, { lang = "ro", theme = "light", width = 375, motion = "reduce", expected = [], prepare } = {}, run) {
  const ctx = await browser.newContext({ viewport: { width, height: 850 }, reducedMotion: motion, colorScheme: theme, locale: lang === "ro" ? "ro-RO" : "en-GB" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !expected.some((e) => m.text().includes(e))) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (r.url().startsWith(sb.url)) errors.push(`browser called Supabase: ${r.url()}`); });
  try {
    await prepare?.(page, ctx);
    const res = await page.goto(base + path, { waitUntil: "networkidle" });
    assert.equal(res.status(), 200, path);
    await ready(page);
    await run(page, ctx, res);
    assert.deepEqual(errors, [], `${path} ${lang} ${theme}`);
  } finally { await ctx.close(); }
}
const h1 = (page) => page.locator("h1").innerText().then((s) => s.replace(/\s+/g, " "));
const RO_TITLE = "Ne pregătim de lansare. Începem pe 5 ianuarie.";

test("blocked pages show the launch page in the browser's language, with share metadata", { skip }, async () => {
  await Promise.all([["/", "ro", RO_TITLE], ["/pricing", "ro", RO_TITLE], ["/dashboard", "en", "Getting ready to launch. We start on January 5."], ["/r/test-abcd", "en", "Getting ready to launch. We start on January 5."]]
    .map(([path, lang, title]) => open(path, { lang }, async (page, _ctx, res) => {
      assert.equal(await h1(page), title);
      assert.equal(new URL(page.url()).pathname, path, "the address stays");
      assert.match(res.headers()["cache-control"], /no-store/);
      assert.equal(res.headers()["x-robots-tag"]?.includes("noindex") ?? false, path !== "/");
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
      assert.equal(await page.locator("header:visible").count(), 1);
      // Comutatorul EN/RO și titlul filei, și la o adresă rescrisă
      await page.locator(".lang button").nth(lang === "ro" ? 0 : 1).click();
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang === "ro" ? "en" : "ro");
      assert.match(await page.title(), lang === "ro" ? /Getting ready to launch/ : /Ne pregătim de lansare/);
    })));
  // Ca robotul WhatsApp / Facebook: metadatele stau în <head>, imaginea există
  for (const ua of ["WhatsApp/2.23.20.0", "facebookexternalhit/1.1"]) {
    const html = await fetch(base, { headers: { "user-agent": ua, "accept-language": "ro" } }).then((r) => r.text());
    const head = html.slice(0, html.indexOf("</head>"));
    assert.match(head, /<title>e-Kudos · Ne pregătim de lansare<\/title>/);
    assert.match(head, /<meta name="description" content="Dă cuvântul fiecărui client\. Începem pe 5 ianuarie 2099\."/);
    const image = /<meta property="og:image" content="([^"]+)"/.exec(head)[1];
    const img = await fetch(base + new URL(image).pathname);
    assert.deepEqual([img.status, img.headers.get("content-type")], [200, "image/png"]);
  }
});

test("accessibility: axe finds nothing on /lansare and /acces, at every width, theme and language; no sideways scroll", { skip }, async () => {
  await Promise.all(["/lansare", "/acces"].flatMap((path) => ["light", "dark"].flatMap((theme) => ["en", "ro"].map((lang) => open(path, { lang, theme }, async (page) => {
    // Fără texturile de fundal, altfel axe nu poate calcula contrastul și îl trece la „incomplete”
    await page.addStyleTag({ content: "*,*::before,*::after{background-image:none !important}body{background:var(--bg) !important}" });
    await page.addScriptTag({ content: AXE });
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const where = `${path} ${lang} ${theme} ${width}px`;
      const r = await page.evaluate(() => window.axe.run({ exclude: ["nextjs-portal"] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] }));
      assert.deepEqual(r.violations.map((v) => [v.id, v.nodes.map((n) => n.target.join(" "))]), [], where);
      assert.ok(r.passes.some((p) => p.id === "color-contrast"), `${where}: contrast was measured`);
      assert.deepEqual(r.incomplete.filter((v) => v.id === "color-contrast").flatMap((v) => v.nodes.map((n) => n.target.join(" "))), [], where);
      assert.ok(await overflow(page) <= 0, `${where} scrolls sideways`);
    }
  })))));
});

test("Romanian letters come from the site's own fonts, with a comma below", { skip }, async () => {
  await Promise.all(["/lansare", "/acces"].map((path) => open(path, {}, async (page, ctx) => {
    const text = await page.locator("main").innerText();
    assert.match(text, path === "/acces" ? /ă[\s\S]*î/ : /ă[\s\S]*Î[\s\S]*â[\s\S]*ț/);
    assert.doesNotMatch(text, /[şţŞŢãÃ]/);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
    for (const selector of ["h1", ".lead, .muted", ".launch-foot a, .back-link"]) {
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      assert.ok(fonts.length && fonts.every((f) => f.isCustomFont && /Bricolage|Hanken/.test(f.familyName)), `${path} ${selector}: ${JSON.stringify(fonts)}`);
    }
  })));
});

test("motion: the viewfinder breathes, and stands still with prefers-reduced-motion", { skip }, async () => {
  const moving = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect.getTiming().iterations === Infinity).length);
  await Promise.all(["no-preference", "reduce"].map((motion) => open("/", { motion }, async (page) => {
    assert.equal(await moving(page), motion === "reduce" ? 0 : 5, motion);
    const s = page.locator(".countdown-n").nth(3), was = await s.innerText();
    await page.waitForFunction((v) => document.querySelectorAll(".countdown-n")[3].innerText !== v, was); // numărătoarea merge oricum
  })));
});

test("countdown: singular and plural units, then the live message with a reload to /", { skip }, async () => {
  const launch = Date.parse(LAUNCH_AT);
  // Ceasul paginii pornește după încărcare, deci și corecția după server e cea reală
  await open("/", { prepare: (page) => page.clock.install() }, async (page) => {
    const units = () => page.locator(".countdown-part").allInnerTexts().then((l) => l.map((x) => x.replace(/\s+/g, " ")));
    const jump = async (left) => { await page.clock.pauseAt(launch - left); await page.clock.runFor(1000); };
    await jump(DAY + 3_600_000 + 61_000 + 1000);
    assert.deepEqual(await units(), ["1 zi", "01 oră", "01 minut", "01 secundă"]);
    await jump(3000);
    assert.deepEqual(await units(), ["0 zile", "00 ore", "00 minute", "02 secunde"]);
    await page.clock.runFor(2000);
    assert.equal(await h1(page), "Suntem live — reîncarcă pagina.");
    assert.equal(await page.getByRole("status").innerText(), "Suntem live — reîncarcă pagina.");
    assert.equal(await page.getByRole("timer").count(), 0);
    assert.equal(await page.getByRole("link", { name: "Reîncarcă pagina" }).getAttribute("href"), "/");
  });
});

test("legal links work, and the way back from them stays on the launch page", { skip }, async () => {
  // Avertisment vechi, doar din `next dev`, la orice navigare între paginile .site (scroll-behavior din site.css)
  await open("/", { expected: ["scroll-behavior: smooth"] }, async (page) => {
    assert.equal(await page.locator('footer a[href="mailto:contact@e-kudos.com"]').count(), 1);
    await page.getByRole("link", { name: "Confidențialitate" }).click();
    await page.waitForURL("**/privacy");
    await page.locator("article.legal").waitFor();
    // Navigare din routerul Next (cerere RSC), rescrisă și ea de middleware
    await page.locator(".site-nav .wordmark").click();
    await page.getByRole("timer").waitFor();
    assert.equal(await h1(page), RO_TITLE);
    await page.getByRole("link", { name: "Acces intern" }).click();
    await page.getByLabel("PIN").waitFor();
  });
});

test("PIN: a wrong one is refused with a message, the right one opens the real site, leaving closes it", { skip }, async () => {
  await open("/acces", { width: 320, expected: ["401 (Unauthorized)"] }, async (page, ctx, res) => {
    assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /noindex, nofollow/);
    const pin = page.getByLabel("PIN");
    assert.deepEqual(await pin.evaluate((e) => [e.type, e.inputMode, e.pattern, e.autocomplete, e.value]), ["password", "numeric", "[0-9]*", "off", ""]);
    assert.ok(!(await res.text()).includes(PIN));
    await pin.fill("111111");
    await page.getByRole("button", { name: "Intră" }).click();
    await page.getByRole("alert").filter({ hasText: "PIN-ul nu e corect" }).waitFor();
    assert.deepEqual(await pin.evaluate((e) => [document.activeElement === e, e.value, e.getAttribute("aria-invalid"), document.getElementById(e.getAttribute("aria-describedby"))?.textContent]),
      [true, "", "true", "PIN-ul nu e corect. Încearcă din nou."]);
    assert.ok(await overflow(page) <= 0);
    assert.deepEqual((await ctx.cookies()).map((c) => c.name), []);

    await pin.fill(PIN);
    await pin.press("Enter");
    await page.waitForURL(`${base}/`);
    await page.locator(".hero").waitFor();
    assert.match(await h1(page), /Give every customer a say/);
    const cookie = (await ctx.cookies()).find((c) => c.name === "ek_preview");
    assert.deepEqual([cookie.httpOnly, cookie.sameSite, cookie.path, cookie.value.startsWith("v1.")], [true, "Lax", "/", true]);
    assert.equal(await page.evaluate(() => document.cookie), "");

    // Panoul rămâne în spatele autentificării lui
    await page.goto(`${base}/dashboard`);
    await page.waitForURL("**/login");
    await ctx.addCookies([{ ...sb.cookie, url: base }]);
    assert.equal(await ctx.request.get(`${base}/dashboard`).then(async (r) => /Cafeneaua Test/.test(await r.text())), true);

    // Ieșirea: butonul de pe /acces, apoi ?preview=off
    await page.goto(`${base}/acces`);
    await ready(page);
    await page.getByRole("button", { name: "Ieși din modul intern" }).click();
    await page.waitForURL("**/lansare");
    await page.goto(`${base}/pricing`);
    assert.equal(await h1(page), RO_TITLE);
    await ctx.addCookies([cookie]);
    await page.goto(`${base}/pricing`);
    assert.notEqual(await h1(page), RO_TITLE);
    await page.goto(`${base}/pricing?preview=off`);
    assert.equal(page.url(), `${base}/pricing`);
    assert.equal(await h1(page), RO_TITLE);
    assert.ok(!(await ctx.cookies()).some((c) => c.name === "ek_preview"));
  });
});
