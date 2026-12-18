// Teste unitare pentru funcțiile pure (fără Next.js / Supabase): npm test
// Node rulează direct fișierele .ts (--experimental-strip-types), deci importurile au extensia .ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNext, DEFAULT_NEXT, emailLooksValid, passwordTooLong } from "../lib/auth.ts";
import { toWhatsAppNumber, whatsAppLink, toE164, dialNumber, telHref } from "../lib/phone.ts";
import { isGoogleReviewUrl } from "../lib/google-review-url.ts";
import { isLang, langFromAcceptLanguage } from "../lib/lang.ts";
import { checkSiteverify } from "../lib/turnstile-check.ts";

test("safeNext keeps internal paths", () => {
  assert.equal(safeNext("/dashboard/print"), "/dashboard/print");
  assert.equal(safeNext("/dashboard?tab=all#x"), "/dashboard?tab=all#x");
});

test("safeNext rejects external and tricky redirects", () => {
  for (const bad of [null, undefined, "", "https://evil.com", "//evil.com", "/\\evil.com", "\\\\evil.com",
    "/%0a/evil.com", "/\t/evil.com", "javascript:alert(1)", "evil.com", "/..//evil.com"]) {
    const out = safeNext(bad);
    assert.ok(out === DEFAULT_NEXT || (out.startsWith("/") && !out.startsWith("//")), `${bad} → ${out}`);
    assert.ok(!/evil\.com/.test(new URL(out, "https://e-kudos.com").host), `${bad} leaves the site`);
  }
  assert.equal(safeNext("https://evil.com"), DEFAULT_NEXT);
  assert.equal(safeNext("//evil.com"), DEFAULT_NEXT);
});

test("email and password helpers", () => {
  assert.ok(emailLooksValid(" a@b.ro "));
  assert.ok(!emailLooksValid("a@b"));
  assert.ok(!passwordTooLong("x".repeat(72)));
  assert.ok(passwordTooLong("ș".repeat(37))); // 74 octeți
});

test("toWhatsAppNumber normalises Romanian numbers", () => {
  assert.equal(toWhatsAppNumber("0761 653 035"), "40761653035");
  assert.equal(toWhatsAppNumber("761653035"), "40761653035");
  assert.equal(toWhatsAppNumber("0040761653035"), "40761653035");
  assert.equal(toWhatsAppNumber("+44 7911 123456"), "447911123456");
});

test("whatsAppLink encodes the message", () => {
  const link = whatsAppLink("0761653035", "Bună ziua & mulțumim? 😊");
  assert.ok(link.startsWith("https://wa.me/40761653035?text="));
  assert.equal(decodeURIComponent(link.split("text=")[1]), "Bună ziua & mulțumim? 😊");
});

test("isGoogleReviewUrl allowlist (same pattern as migration 009)", () => {
  for (const ok of ["https://g.page/r/CabcXYZ/review", "https://maps.app.goo.gl/AbC123", "https://goo.gl/maps/x",
    "https://search.google.com/local/writereview?placeid=ChIJ123", "https://www.google.ro/maps/place/X",
    "https://maps.google.com/?cid=1", "https://google.co.uk/search?q=x", "https://g.co/kgs/abc"]) {
    assert.ok(isGoogleReviewUrl(ok), ok);
  }
  for (const bad of ["https://evil.com", "https://google.com.evil.com/x", "https://google.com@evil.com/",
    "http://g.page/r/x", "javascript:alert(1)", "https://evilgoogle.com/x", "https://g.page.evil.com/", "https://g.page/r/x y"]) {
    assert.ok(!isGoogleReviewUrl(bad), bad);
  }
});

test("language helpers", () => {
  assert.ok(isLang("ro") && isLang("en") && !isLang("de") && !isLang(null));
  assert.equal(langFromAcceptLanguage("ro-RO,ro;q=0.9,en;q=0.8"), "ro");
  assert.equal(langFromAcceptLanguage("de-DE,en;q=0.5,ro;q=0.7"), "ro");
  assert.equal(langFromAcceptLanguage("de-DE"), null);
  assert.equal(langFromAcceptLanguage(""), null);
});

// Numerele ajung salvate doar ca cifre (câmpul de pe /r/[slug] elimină „+”, spațiile, cratimele)
const digits = (s) => s.replace(/\D/g, "");

test("phone numbers: Romanian mobile and landline in every common format", () => {
  for (const raw of ["0722 123 456", "+40 722 123 456", "0040 722 123 456", "722123456", "40722123456"]) {
    assert.equal(toWhatsAppNumber(digits(raw)), "40722123456", raw);
    assert.equal(toE164(digits(raw)), "+40722123456", raw);
    assert.equal(telHref(digits(raw)), "tel:+40722123456", raw);
  }
  // Fix: Brașov (0268…) și București (021…), cu sau fără 0, cu sau fără +40
  for (const raw of ["0268 123 456", "+40 268 123 456", "268123456"]) assert.equal(toE164(digits(raw)), "+40268123456", raw);
  for (const raw of ["021 234 5678", "0040 21 234 5678", "212345678"]) assert.equal(toE164(digits(raw)), "+40212345678", raw);
});

test("phone numbers: non-Romanian international numbers keep their country code", () => {
  assert.equal(toE164(digits("+44 7911 123456")), "+447911123456");
  assert.equal(toE164(digits("0044 7911 123456")), "+447911123456");
  assert.equal(toE164(digits("+49 30 1234567")), "+49301234567");
  assert.equal(toE164(digits("+1 (555) 123-4567")), "+15551234567");
  assert.equal(toE164(digits("+373 69 123 456")), "+37369123456");
});

test("phone numbers: ambiguous local foreign numbers are dialled as typed, never as +0…", () => {
  // UK local (11 cifre cu 0) și Moldova locală (9 cifre cu 0): țara nu se poate deduce
  assert.equal(toE164("07911123456"), null);
  assert.equal(telHref("07911123456"), "tel:07911123456");
  assert.equal(toE164("069123456"), null);
  assert.equal(dialNumber("069123456"), "069123456");
  // Niciodată „+0…” și niciodată mai mult de 15 cifre
  for (const raw of ["0722123456", "07911123456", "069123456", "447911123456", "123456789012345"]) {
    const d = dialNumber(raw);
    assert.ok(!d.startsWith("+0") && d.replace("+", "").length <= 15, `${raw} → ${d}`);
  }
});

test("Turnstile siteverify: action and hostname are enforced in production", () => {
  const prod = { VERCEL_ENV: "production" };
  const ok = { success: true, action: "feedback", hostname: "e-kudos.com" };
  assert.deepEqual(checkSiteverify(ok, "https://e-kudos.com", prod), { ok: true });
  assert.ok(checkSiteverify({ ...ok, hostname: "www.e-kudos.com" }, "https://e-kudos.com", prod).ok);
  assert.equal(checkSiteverify({ ...ok, success: false }, "https://e-kudos.com", prod).reason, "rejected");
  assert.equal(checkSiteverify({ ...ok, action: "login" }, "https://e-kudos.com", prod).reason, "action");
  assert.equal(checkSiteverify({ ...ok, action: undefined }, "https://e-kudos.com", prod).reason, "action");
  assert.equal(checkSiteverify({ ...ok, hostname: "evil.com" }, "https://e-kudos.com", prod).reason, "hostname");
  assert.equal(checkSiteverify({ ...ok, hostname: "app-reviews-zeta.vercel.app" }, "https://e-kudos.com", prod).reason, "hostname");
  // Production ignores the preview-only extras
  assert.equal(checkSiteverify({ ...ok, hostname: "localhost" }, "https://e-kudos.com", prod).reason, "hostname");
});

test("Turnstile siteverify: env override and non-production deployments", () => {
  const ok = { success: true, action: "feedback", hostname: "app-reviews-zeta.vercel.app" };
  const prod = { VERCEL_ENV: "production", TURNSTILE_ALLOWED_HOSTNAMES: "e-kudos.com, app-reviews-zeta.vercel.app" };
  assert.ok(checkSiteverify(ok, "https://e-kudos.com", prod).ok);
  assert.ok(checkSiteverify({ ...ok, hostname: "anything.example" }, "https://e-kudos.com", { VERCEL_ENV: "production", TURNSTILE_ALLOWED_HOSTNAMES: "*" }).ok);
  const preview = { VERCEL_ENV: "preview", VERCEL_URL: "app-reviews-git-x.vercel.app" };
  assert.ok(checkSiteverify({ ...ok, hostname: "app-reviews-git-x.vercel.app" }, "https://e-kudos.com", preview).ok);
  // Cloudflare test keys (hostname example.com, no action) work locally
  assert.ok(checkSiteverify({ success: true, hostname: "example.com" }, "https://e-kudos.com", {}).ok);
  assert.equal(checkSiteverify({ ...ok, hostname: "evil.com" }, "https://e-kudos.com", preview).reason, "hostname");
});

import { cpLength, cpSlice, mbCeil } from "../lib/text.ts";

test("cpLength counts Unicode code points like Postgres char_length", () => {
  assert.equal(cpLength(""), 0);
  assert.equal(cpLength("abc"), 3);
  assert.equal(cpLength("ăîșțâ"), 5);
  assert.equal(cpLength("😀"), 1); // 2 unități UTF-16
  assert.equal(cpLength("😀".repeat(1000)), 1000);
  assert.equal("😀".repeat(1000).length, 2000);
  for (const s of ["\uD800x", "x\uDC00", "\uD83D", "a😀\uD83Db"]) assert.equal(cpLength(s), [...s].length, JSON.stringify(s));
});

test("cpSlice never splits a surrogate pair", () => {
  assert.equal(cpSlice("abc", 2), "ab");
  assert.equal(cpSlice("abc", 0), "");
  assert.equal(cpSlice("abc", -1), "");
  assert.equal(cpSlice("abc", 10), "abc");
  assert.equal(cpSlice("a😀b", 2), "a😀");
  const big = "😀".repeat(1200);
  const cut = cpSlice(big, 1000);
  assert.equal(cpLength(cut), 1000);
  assert.equal(cut, "😀".repeat(1000));
  assert.ok(!/[\uD800-\uDBFF]$/.test(cpSlice("x😀".repeat(600), 1001)), "no lone high surrogate");
});

test("mbCeil rounds file sizes up so just-over-limit never reads 2.0 MB", () => {
  const MB = 1024 * 1024;
  assert.equal(mbCeil(2 * MB + 1), "2.1");
  assert.equal(mbCeil(2 * MB + 50 * 1024), "2.1");
  assert.equal(mbCeil(2.5 * MB), "2.5");
  assert.equal(mbCeil(3 * MB), "3.0");
  assert.equal(mbCeil(10 * MB + 1), "10.1");
});
