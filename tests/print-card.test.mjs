// Cardul QR de printat: culori de accent sigure la print, variabile CSS per stil, formate de hârtie. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCENTS, ACCENT_IDS, DEFAULT_ACCENT, LOOKS, PAPERS, cardVars, contrastRatio, isAccentId } from "../lib/print-card.ts";

test("seven accent presets, coral (e-Kudos) is the default", () => {
  assert.deepEqual(ACCENT_IDS, ["coral", "charcoal", "emerald", "forest", "navy", "burgundy", "espresso"]);
  assert.equal(DEFAULT_ACCENT, "coral");
  assert.ok(isAccentId("navy") && !isAccentId("pink") && !isAccentId(undefined) && !isAccentId("toString"));
});

test("contrastRatio matches WCAG reference values", () => {
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff") * 10) / 10, 21);
  assert.equal(contrastRatio("#777777", "#777777"), 1);
  assert.equal(Math.round(contrastRatio("#ffffff", "#767676") * 100) / 100, 4.54);
});

test("every preset is print-safe: the white text and the star outlines read on it and on white paper", () => {
  for (const id of ACCENT_IDS) {
    assert.match(ACCENTS[id], /^#[0-9a-f]{6}$/, id);
    assert.ok(contrastRatio("#ffffff", ACCENTS[id]) >= 4.5, `${id}: ${contrastRatio("#ffffff", ACCENTS[id]).toFixed(2)}`);
  }
});

test("cardVars: paper and full colour use the accent, B&W ignores it, the QR code never gets it", () => {
  for (const look of ["classic", "dark"]) assert.deepEqual(cardVars(look, "navy"), { "--pc-accent": "#1f3a6b" });
  assert.deepEqual(cardVars("mono", "burgundy"), {});
  assert.equal(cardVars("classic", "bogus")["--pc-accent"], ACCENTS.coral);
  for (const id of ACCENT_IDS) for (const look of LOOKS) assert.ok(!Object.keys(cardVars(look, id)).some((k) => /qr/i.test(k)));
});

test("paper formats: the cards fill the printed sheet, every card keeps the A-series proportion", () => {
  const sheet = { "A5 portrait": [148, 210], "A4 portrait": [210, 297], "A4 landscape": [297, 210] };
  for (const [id, p] of Object.entries(PAPERS)) {
    const [w, h] = p.size, [sw, sh] = sheet[p.page];
    assert.ok(Math.abs((w * h * p.copies) / (sw * sh) - 1) < 0.01, `${id} fills ${p.page}`);
    assert.ok(Math.abs(Math.max(w, h) / Math.min(w, h) - Math.SQRT2) < 0.01, id);
    assert.equal(!!p.landscape, w > h, id);
  }
});
