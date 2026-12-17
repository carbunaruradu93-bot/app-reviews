// Teste unitare pentru funcțiile pure (fără Next.js / Supabase): npm test
// Node rulează direct fișierele .ts (--experimental-strip-types), deci importurile au extensia .ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNext, DEFAULT_NEXT, emailLooksValid, passwordTooLong } from "../lib/auth.ts";
import { toWhatsAppNumber, whatsAppLink } from "../lib/phone.ts";
import { isGoogleReviewUrl } from "../lib/google-review-url.ts";
import { isLang, langFromAcceptLanguage } from "../lib/lang.ts";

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
