// Teste în browser (Chrome) pe aplicația reală (`next dev`) și un Supabase fals, local. npm run test:e2e
// Chrome: CHROME_PATH, altfel cel instalat (în CI, google-chrome al imaginii ubuntu). Fără Chrome: local se sar, în CI pică.
// `next dev` scrie în .next: rulează-le înainte de `npm run build` (ca în CI) și fără alt server pornit pe acest folder.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { BIZ, startFakeSupabase } from "./fake-supabase.mjs";
import { muteKey, signMuteToken } from "../../lib/alert-mute.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const chrome = [process.env.CHROME_PATH, "/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
const skip = chrome || process.env.CI ? false : "Chrome not found (set CHROME_PATH)";
const SECRET = "e2e-secret-e2e-secret-e2e-secret";
const R = "/r/test-abcd";
let base, sb, server, browser;

before(async () => {
  if (skip) return;
  sb = await startFakeSupabase();
  const port = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: ROOT, stdio: "ignore", detached: true,
    env: { ...process.env, NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SUPABASE_URL: sb.url, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
      NOTIFY_WEBHOOK_SECRET: SECRET, NEXT_PUBLIC_TURNSTILE_SITE_KEY: "", TURNSTILE_SECRET_KEY: "", GOOGLE_OAUTH_CLIENT_ID: "" },
  });
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/robots.txt`).then((r) => r.ok, () => false)) break;
    if (i > 240) throw new Error("next dev did not start");
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({ executablePath: chrome });
  // Prima cerere compilează pagina: le pornim pe toate odată
  await Promise.all([R, "/accessibility", "/privacy", "/terms", "/", "/alerts/unsubscribe", "/api/alerts/unsubscribe"].map((p) => fetch(base + p, { redirect: "manual" })));
}, { timeout: 120_000 });
after(async () => {
  await browser?.close();
  if (server) try { process.kill(-server.pid); } catch {}
  await sb?.close();
});

// Serverul trimite pagina înaintea JavaScript-ului: așteptăm ca React să preia butoanele și, dacă o limbă e salvată,
// ca ea să fie aplicată (după hidratare). Altfel un clic sau o citire prea devreme ar pica pe o mașină încărcată.
async function ready(page, lang) {
  await page.waitForFunction((l) => {
    const b = document.querySelector("main button, header button");
    return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps")) && (!l || document.documentElement.lang === l);
  }, lang ?? null);
}
// Pagină nouă (context curat); la final nicio eroare în consolă, inclusiv de hidratare
async function open(path, { lang, theme = "light", width = 375, owner = false } = {}, run) {
  const ctx = await browser.newContext({ viewport: { width, height: 850 }, reducedMotion: "reduce", locale: "en-GB" });
  await ctx.addInitScript(([l, t]) => { if (l && !localStorage.getItem("lang")) localStorage.setItem("lang", l); localStorage.setItem("theme", t); }, [lang, theme]);
  if (owner) await ctx.addCookies([{ ...sb.cookie, url: base }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    const res = await page.goto(base + path, { waitUntil: "networkidle" });
    assert.equal(res.status(), 200, path);
    await ready(page, lang);
    await run(page, ctx);
    assert.deepEqual(errors, [], path);
  } finally { await ctx.close(); }
}
const htmlLang = (page) => page.evaluate(() => document.documentElement.lang);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const star = (page, n) => page.locator("[role=radio]").nth(n - 1);

test("security.txt: 200, text/plain, no redirect", { skip }, async () => {
  const r = await fetch(`${base}/.well-known/security.txt`, { redirect: "manual" });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /^text\/plain; charset=utf-8$/i);
  assert.match(await r.text(), /^Contact: mailto:/);
});

test("<html lang> follows EN/RO on every kind of page, without hydration errors", { skip }, async () => {
  const token = signMuteToken(muteKey({ NOTIFY_WEBHOOK_SECRET: SECRET }), BIZ);
  await Promise.all(["/", "/privacy", "/accessibility", R, `/alerts/unsubscribe?token=${token}`].map((path) => open(path, {}, async (page) => {
    // Pe site bara .top a aplicației există, dar e ascunsă: doar comutatorul vizibil
    const toggle = page.locator(".lang:visible button");
    const seen = [await htmlLang(page)];
    for (const i of [1, 0, 1]) { await toggle.nth(i).click(); seen.push(await htmlLang(page)); }
    assert.deepEqual(seen, ["en", "ro", "en", "ro"], path);
    await page.reload({ waitUntil: "networkidle" });
    await ready(page, "ro"); // alegerea salvată se aplică după hidratare
  })));
});

test("/accessibility, /privacy and /terms: footer link, no unresolved token, the English quote is marked", { skip }, async () => {
  await Promise.all(["accessibility", "privacy", "terms"].flatMap((kind) => ["en", "ro"].map((lang) => open(`/${kind}`, { lang, width: 320 }, async (page) => {
    const text = await page.locator("article.legal").innerText();
    assert.doesNotMatch(text, /\{[a-zA-Z.]+\}|\]\(|undefined/);
    assert.equal(await page.locator('.site-footer a[href="/accessibility"]').innerText(), lang === "en" ? "Accessibility" : "Accesibilitate");
    assert.ok(await overflow(page) <= 0, `${kind} ${lang} overflows`);
    if (kind === "accessibility") assert.match(text, /WCAG\) 2\.1/);
    if (kind === "privacy") assert.equal(await page.locator("blockquote").getAttribute("lang"), "en");
  }))));
});

test("stars: a radiogroup that works from the keyboard, with a visible focus", { skip }, async () => {
  await open(R, { lang: "ro" }, async (page) => {
    const state = () => page.evaluate(() => {
      const all = [...document.querySelectorAll("[role=radiogroup] [role=radio]")];
      return { checked: all.findIndex((e) => e.getAttribute("aria-checked") === "true") + 1, tab: all.map((e, i) => (e.tabIndex === 0 ? i + 1 : 0)).filter(Boolean), focus: all.indexOf(document.activeElement) + 1 };
    });
    assert.deepEqual(await page.locator("[role=radio]").evaluateAll((l) => l.map((e) => e.getAttribute("aria-label"))), ["1 stea", "2 stele", "3 stele", "4 stele", "5 stele"]);
    assert.ok(await page.locator("[role=radiogroup]").getAttribute("aria-label"));
    assert.deepEqual(await state(), { checked: 0, tab: [1], focus: 0 });
    for (let i = 0; i < 10 && !(await state()).focus; i++) await page.keyboard.press("Tab");
    assert.equal((await state()).focus, 1);
    assert.ok(await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle === "solid" && parseFloat(s.outlineWidth) >= 2; }), "focus outline");
    for (const [key, n] of [["Space", 1], ["ArrowRight", 2], ["ArrowRight", 3], ["ArrowLeft", 2], ["Enter", 2], ["End", 5], ["ArrowRight", 1], ["ArrowLeft", 5], ["Home", 1]]) {
      await page.keyboard.press(key);
      assert.deepEqual(await state(), { checked: n, tab: [n], focus: n }, key);
    }
  });
});

test("no review gating: the Google invitation and button are identical for 1 to 5 stars", { skip }, async () => {
  await Promise.all(["light", "dark"].map((theme) => open(R, { theme, width: 320 }, async (page) => {
    const seen = [];
    for (const n of [1, 2, 3, 4, 5]) {
      await star(page, n).click();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400); // tranziția de hover a butonului
      seen.push(await page.locator(".google-box").evaluate((box) => {
        const a = box.querySelector("a.google-cta"), s = getComputedStyle(a), r = a.getBoundingClientRect(), b = box.getBoundingClientRect();
        return JSON.stringify([box.outerHTML, s.backgroundColor, s.color, s.fontSize, s.opacity, r.width, r.height, r.top + scrollY, b.top + scrollY]);
      }));
    }
    assert.equal(new Set(seen).size, 1);
    assert.match(seen[0], /https:\/\/g\.page\/r\/abc\/review/);
  })));
});

test("GDPR note next to Send: names the business, opens the policy in a new tab, keeps the typed text", { skip }, async () => {
  const text = {
    ro: "Mesajul și datele de contact ajung doar la Cafeneaua Test (operatorul datelor), procesate tehnic prin e-Kudos.",
    en: "Your message and contact details go only to Cafeneaua Test (the data controller), processed technically through e-Kudos.",
  };
  await Promise.all([["ro", "light", 1], ["en", "dark", 3]].map(([lang, theme, n]) => open(R, { lang, theme, width: 320 }, async (page, ctx) => {
    await star(page, n).click();
    const note = page.locator("#c-privacy"), send = page.locator(".panel .btn-block");
    assert.ok((await note.innerText()).startsWith(text[lang]));
    assert.match(await send.getAttribute("aria-describedby"), /c-privacy/);
    const [a, b] = [await note.boundingBox(), await send.boundingBox()];
    assert.ok(b.y > a.y && b.y - (a.y + a.height) < 40, "right above Send");
    assert.ok(await overflow(page) <= 0);
    await page.fill("#m", "Textul meu");
    await page.fill("#c", "0722123456");
    const link = note.locator("a");
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    const [tab] = await Promise.all([ctx.waitForEvent("page"), link.click()]);
    await tab.waitForURL("**/privacy");
    assert.deepEqual([await page.inputValue("#m"), await page.inputValue("#c")], ["Textul meu", "0722123456"]);
  })));
});

test("alert emails: opening the link changes nothing, the button turns them off, the dashboard turns them on", { skip }, async () => {
  const token = signMuteToken(muteKey({ NOTIFY_WEBHOOK_SECRET: SECRET }), BIZ);
  const get = await fetch(`${base}/api/alerts/unsubscribe?token=${token}&lang=ro`);
  assert.match(get.url, /\/alerts\/unsubscribe\?token=/);
  await open(`/alerts/unsubscribe?token=${token}&lang=ro`, { width: 320 }, async (page) => {
    assert.equal(await htmlLang(page), "ro");
    assert.ok(await overflow(page) <= 0);
    assert.deepEqual([sb.state.mutes, sb.state.business.email_alerts], [[], true]);
    await page.getByRole("button", { name: "Oprește alertele" }).click();
    await page.getByRole("heading", { name: "Alertele sunt oprite" }).waitFor();
    assert.deepEqual([sb.state.mutes, sb.state.business.email_alerts], [[BIZ], false]);
  });
  await open("/alerts/unsubscribe?token=expired", {}, async (page) => {
    await page.getByRole("heading", { name: "This link doesn't work anymore" }).waitFor();
    assert.equal(await page.locator("form").count(), 0);
  });
  await open("/dashboard", { lang: "en", owner: true }, async (page) => {
    const sw = page.getByRole("switch", { name: /Email alerts/ });
    assert.equal(await sw.isChecked(), false);
    await sw.press("Space");
    await page.getByText("We email you as soon as").waitFor();
    assert.equal(sb.state.business.email_alerts, true);
  });
});

test("dashboard confirmations: focus goes to Cancel, Esc cancels and returns to the button", { skip }, async () => {
  await open("/dashboard", { lang: "en", owner: true }, async (page) => {
    const label = () => page.evaluate(() => document.activeElement.getAttribute("aria-label") ?? document.activeElement.textContent);
    await page.getByRole("button", { name: "Delete this feedback permanently" }).first().press("Enter");
    assert.equal(await label(), "Cancel");
    await page.keyboard.press("Escape");
    assert.equal(await label(), "Delete this feedback permanently");
    await page.getByRole("button", { name: "Reply on WhatsApp" }).first().press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.tagName), "TEXTAREA");
    await page.keyboard.press("Escape");
    assert.match(await label(), /Reply on WhatsApp/);
    await page.getByRole("button", { name: /Add logo/ }).press("Enter");
    assert.equal(await page.locator("dialog[open]").count(), 1);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("dialog[open]").count(), 0);
  });
});

test("print: every paper format is exactly one page, options work from the keyboard", { skip }, async () => {
  await open("/dashboard/print", { lang: "ro", owner: true, width: 1280 }, async (page) => {
    const copies = { A5: 1, TENT: 2, A4: 1, "2A5": 2, "4A6": 4 };
    const papers = page.locator("input[name=print-paper]");
    await papers.first().focus();
    for (const [i, [paper, n]] of Object.entries(copies).entries()) {
      if (i) await page.keyboard.press("ArrowRight");
      await page.locator(`.print-sheet[data-paper="${paper}"]`).waitFor();
      assert.equal(await page.locator(".print-sheet .qc").count(), n, paper);
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      assert.equal((pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length, 1, `${paper}: one page`);
    }
    // Alb-negru: culoarea de accent nu se mai poate alege, iar cardul nu o primește
    await page.locator("input[name=print-look]").nth(2).check({ force: true });
    assert.ok(await page.locator("input[name=print-accent]").first().isDisabled());
    assert.doesNotMatch(await page.locator(".print-sheet .qc").first().getAttribute("style") ?? "", /--pc-accent/);
  });
});

test("deleting a feedback: a double tap does nothing, a deliberate confirm deletes once", { skip }, async () => {
  await open("/dashboard", { lang: "ro", owner: true, width: 375 }, async (page) => {
    let deletes = 0;
    page.on("request", (r) => { if (r.method() === "DELETE") deletes++; });
    // Al doilea clic chiar pe „Ștergi definitiv?”, imediat ce apare (oriunde l-ar așeza layoutul)
    await page.evaluate(async () => {
      document.querySelector("#fb-panel [data-ask]").click();
      while (!document.querySelector("#fb-panel .danger")) await new Promise(requestAnimationFrame);
      document.querySelector("#fb-panel .danger").click();
    });
    await page.waitForTimeout(800);
    assert.equal(deletes, 0);
    await page.locator("#fb-panel .danger").click();
    await page.waitForTimeout(300);
    assert.equal(deletes, 1);
  });
});

test("home page: the Google button of the demo keeps its text and icons inside, at every width", { skip }, async () => {
  await Promise.all(["en", "ro"].map((lang) => open("/", { lang }, async (page) => {
    for (const width of [320, 375, 660, 700, 768, 980, 1024, 1100, 1180, 1280, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      const room = await page.locator(".google-cta").evaluateAll((all) => Math.min(...all.flatMap((el) => {
        const inside = document.createRange();
        inside.selectNodeContents(el);
        const a = el.getBoundingClientRect(), b = inside.getBoundingClientRect();
        return [b.left - a.left, a.right - b.right, b.top - a.top, a.bottom - b.bottom];
      })));
      assert.ok(room >= 3, `${lang} ${width}px: ${room}`);
    }
  })));
});

test("a browser without oklch() still shows the rating, the fields and the buttons", { skip }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 850 }, reducedMotion: "reduce", colorScheme: "light" });
  // O funcție de culoare necunoscută se poartă ca oklch() într-un browser vechi, inclusiv în condiția @supports
  await ctx.route(/\.css(\?|$)/, async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replaceAll("oklch(", "unknown(") });
  });
  try {
    const page = await ctx.newPage();
    await page.goto(base + R, { waitUntil: "networkidle" });
    await ready(page);
    await star(page, 2).click();
    await page.waitForTimeout(500); // tranziția de umplere a stelelor
    const look = await page.evaluate(() => {
      const css = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
      return { on: css(".star.on path", "fill"), off: css(".star:not(.on) path", "fill"), button: css(".google-cta", "backgroundColor"), field: css("#m", "borderTopColor"), card: css(".review-card", "backgroundColor") };
    });
    assert.deepEqual(look, { on: "rgb(231, 68, 30)", off: "rgb(244, 241, 237)", button: "rgb(34, 27, 25)", field: "rgb(127, 117, 112)", card: "rgb(253, 252, 249)" });
  } finally { await ctx.close(); }
});
