// lib/phone.ts (BUG-006): wa.me / „+…” doar când țara e sigură. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { dialNumber, parsePhone, phoneInputDigits, telHref, toE164, toWhatsAppNumber, whatsAppLink } from "../lib/phone.ts";

// Ce salvează câmpul de pe /r/[slug]: doar cifre, cu „+” inițial transformat în „00” (max 16, ca acolo)
const stored = (s) => phoneInputDigits(s, 16);

test("phoneInputDigits: digits only, a leading + becomes 00", () => {
  assert.equal(stored("0722 123 456"), "0722123456");
  assert.equal(stored("+40 722 123 456"), "0040722123456");
  assert.equal(stored("  +44 (7911) 123-456"), "00447911123456");
  assert.equal(stored("+0040722123456"), "0040722123456"); // nu „0000…”
  assert.equal(stored("0040 722 123 456"), "0040722123456");
  assert.equal(stored("07+22"), "0722"); // „+” în mijloc: ignorat
  assert.equal(stored("abc"), "");
  assert.equal(phoneInputDigits("1".repeat(30), 16).length, 16);
});

test("Romanian numbers: local 0[237]…, 40…, 0040…, +40…", () => {
  for (const raw of ["0722 123 456", "+40 722 123 456", "0040 722 123 456", "40722123456", "40 722 123 456"]) {
    assert.equal(toWhatsAppNumber(stored(raw)), "40722123456", raw);
    assert.equal(toE164(stored(raw)), "+40722123456", raw);
    assert.equal(telHref(stored(raw)), "tel:+40722123456", raw);
    assert.equal(parsePhone(stored(raw)).kind, "ro", raw);
  }
  for (const raw of ["0268 123 456", "+40 268 123 456"]) assert.equal(toE164(stored(raw)), "+40268123456", raw);
  for (const raw of ["021 234 5678", "0040 21 234 5678"]) assert.equal(toE164(stored(raw)), "+40212345678", raw);
});

test("international numbers only when typed with + or 00", () => {
  assert.equal(toE164(stored("+44 7911 123456")), "+447911123456");
  assert.equal(toE164(stored("0044 7911 123456")), "+447911123456");
  assert.equal(toE164(stored("+49 30 1234567")), "+49301234567");
  assert.equal(toE164(stored("+1 (555) 123-4567")), "+15551234567");
  assert.equal(toE164(stored("+373 69 123 456")), "+37369123456");
  assert.equal(toE164(stored("+39 312 345 6789")), "+393123456789");
  assert.equal(parsePhone(stored("+39 312 345 6789")).kind, "intl");
  // „+” rămas în textul brut (nu vine din DB, dar e explicit)
  assert.equal(toWhatsAppNumber("+44 7911 123456"), "447911123456");
});

test("ambiguous numbers never get a fabricated country (audit BUG-006)", () => {
  // Mobil italian fără +39 (NU +31 Olanda), 9 cifre străine, UK local, Moldova locală,
  // rânduri vechi salvate fără „00”, mobil RO fără 0 (9 cifre: poate fi și PL / ES / CZ)
  for (const raw of ["3123456789", "123456789", "07911123456", "069123456", "447911123456", "37369123456",
    "722123456", "268123456", "0812345678", "0012", "00", "0040123456789", "40123456789", "123456789012345"]) {
    assert.equal(toWhatsAppNumber(raw), null, raw);
    assert.equal(toE164(raw), null, raw);
    assert.equal(whatsAppLink(raw, "Bună"), null, raw);
    assert.equal(parsePhone(raw).kind, "unknown", raw);
    // afișat și format exact cum a fost scris: niciodată „+…” inventat
    assert.equal(dialNumber(raw), raw, raw);
    assert.equal(telHref(raw), `tel:${raw}`, raw);
  }
});

test("whatsAppLink encodes the message", () => {
  const link = whatsAppLink("0761653035", "Bună ziua & mulțumim? 😊");
  assert.ok(link.startsWith("https://wa.me/40761653035?text="));
  assert.equal(decodeURIComponent(link.split("text=")[1]), "Bună ziua & mulțumim? 😊");
});
