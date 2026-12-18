// Cardul QR de printat: culori de accent sigure la print, variabile CSS per stil. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCENTS, ACCENT_IDS, DEFAULT_ACCENT, STAR_COLOR, cardVars, contrastRatio, isAccentId } from "../lib/print-card.ts";

test("six accent presets, emerald (e-Kudos) is the default", () => {
  assert.deepEqual(ACCENT_IDS, ["emerald", "charcoal", "forest", "navy", "burgundy", "espresso"]);
  assert.equal(DEFAULT_ACCENT, "emerald");
  assert.equal(ACCENTS.emerald.accent, "#1f6f5c"); // culoarea de până acum
  assert.equal(ACCENTS.emerald.dark, "#173a34");
  assert.ok(isAccentId("navy") && !isAccentId("pink") && !isAccentId(undefined) && !isAccentId("toString"));
});

test("contrastRatio matches WCAG reference values", () => {
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff") * 10) / 10, 21);
  assert.equal(contrastRatio("#777777", "#777777"), 1);
  assert.equal(Math.round(contrastRatio("#ffffff", "#767676") * 100) / 100, 4.54);
});

test("every preset is dark and print-safe: white text >= 4.5:1, icons on soft >= 3:1", () => {
  for (const id of ACCENT_IDS) {
    const a = ACCENTS[id];
    for (const hex of [a.accent, a.dark, a.soft]) assert.match(hex, /^#[0-9a-f]{6}$/, `${id} ${hex}`);
    assert.ok(contrastRatio("#ffffff", a.accent) >= 4.5, `${id}: white on accent ${contrastRatio("#ffffff", a.accent).toFixed(2)}`);
    assert.ok(contrastRatio("#ffffff", a.dark) >= 7, `${id}: white on dark header ${contrastRatio("#ffffff", a.dark).toFixed(2)}`);
    assert.ok(contrastRatio(a.accent, a.soft) >= 3, `${id}: icon on soft ${contrastRatio(a.accent, a.soft).toFixed(2)}`);
    assert.ok(contrastRatio(STAR_COLOR.onDark, a.dark) >= 3, `${id}: stars on dark header ${contrastRatio(STAR_COLOR.onDark, a.dark).toFixed(2)}`);
  }
  assert.ok(contrastRatio(STAR_COLOR.light, "#ffffff") >= 2.5, "gold stars still visible on white paper");
  assert.ok(contrastRatio(STAR_COLOR.mono, "#ffffff") >= 15);
});

test("cardVars: classic uses the accent, dark header the darker shade, B&W ignores the accent", () => {
  assert.deepEqual(cardVars("classic", "navy"), { "--pc-accent": "#1f3a6b", "--pc-accent-soft": "#e7ebf4", "--pc-star": STAR_COLOR.light });
  assert.deepEqual(cardVars("dark", "navy"), { "--pc-accent": "#15274a", "--pc-accent-soft": "#e7ebf4", "--pc-star": STAR_COLOR.onDark });
  assert.deepEqual(cardVars("mono", "burgundy"), {});
  assert.equal(cardVars("classic", "bogus")["--pc-accent"], ACCENTS.emerald.accent);
  // QR-ul nu primește niciodată accentul: variabilele nu ating culorile codului
  for (const id of ACCENT_IDS) for (const look of ["classic", "dark", "mono"]) {
    assert.ok(!Object.keys(cardVars(look, id)).some((k) => /qr/i.test(k)));
  }
});
