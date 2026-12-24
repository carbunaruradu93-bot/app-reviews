// app/tokens.css: varianta sRGB pentru browserele fără oklch() ține pasul cu tokenii oklch(). npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [main, fallback] = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8").split("@supports not (color:oklch(0% 0 0)){");

// oklch → sRGB (CSS Color 4), canalele din afara gamei tăiate, ca în browser
function srgb(value) {
  const [, l, c, h, a] = /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(value);
  const L = l / 100, A = c * Math.cos((h * Math.PI) / 180), B = c * Math.sin((h * Math.PI) / 180);
  const x = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, y = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, z = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
  return [...rgb.map((v) => { const u = Math.min(1, Math.max(0, v)); return Math.round(255 * (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055)); }), Number(a ?? 1)];
}
const parse = (v) => (v[0] === "#" ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)).concat(1) : v.match(/[\d.]+/g).map(Number));
// Selector → { --token: valoare }, din toate blocurile cu același selector
function rules(css) {
  const out = {};
  for (const [, sel, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const bag = (out[sel.trim()] ??= {});
    for (const [, k, v] of body.matchAll(/(--[a-z0-9-]+):((?:oklch|rgba?)\([^()]*\)|#[0-9a-f]{6})(?=;|$)/g)) bag[k] = v;
  }
  return out;
}

test("every oklch() colour token has the same colour in the sRGB fallback, in both themes", () => {
  const want = rules(main), got = rules(fallback);
  let n = 0;
  for (const [sel, tokens] of Object.entries(want)) {
    for (const [name, value] of Object.entries(tokens)) {
      if (!value.startsWith("oklch(")) continue;
      const fb = got[sel]?.[name];
      assert.ok(fb, `${sel} ${name}: no fallback`);
      const a = srgb(value), b = parse(fb);
      assert.ok(a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) < 0.01, `${sel} ${name}: ${a} vs ${b}`);
      n++;
    }
  }
  assert.ok(n > 80, `${n} tokens compared`);
});
