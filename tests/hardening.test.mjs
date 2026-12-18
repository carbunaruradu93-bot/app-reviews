// Plafonul alertelor (app/api/notify) și surogatele fără pereche (app/api/feedback). npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALERTS_PER_HOUR, DEFAULT_ALERTS_PER_DAY, capDecision, dailyCap } from "../lib/alert-cap.ts";
import { cpLength, hasLoneSurrogate, stripLoneSurrogates } from "../lib/text.ts";

test("dailyCap: default 70, valid env override, junk ignored", () => {
  assert.equal(DEFAULT_ALERTS_PER_DAY, 70);
  assert.equal(ALERTS_PER_HOUR, 15);
  for (const raw of [undefined, "", " ", "0", "-5", "abc", "1.5", "100000", "Infinity", "NaN"]) {
    assert.equal(dailyCap(raw), 70, String(raw));
  }
  assert.equal(dailyCap("40"), 40);
  assert.equal(dailyCap(" 90 "), 90);
});

test("capDecision: per row, then per business per hour, then global per day", () => {
  const L = { perHour: 15, perDay: 70 };
  assert.equal(capDecision({ forRow: 0, businessLastHour: 0, allLastDay: 0 }, L), null);
  assert.equal(capDecision({ forRow: 1, businessLastHour: 0, allLastDay: 0 }, L), "already_alerted");
  assert.equal(capDecision({ forRow: 0, businessLastHour: 14, allLastDay: 69 }, L), null);
  assert.equal(capDecision({ forRow: 0, businessLastHour: 15, allLastDay: 0 }, L), "hourly_cap");
  assert.equal(capDecision({ forRow: 0, businessLastHour: 3, allLastDay: 70 }, L), "daily_cap");
  assert.equal(capDecision({ forRow: 0, businessLastHour: 3, allLastDay: 500 }, L), "daily_cap");
});

test("stripLoneSurrogates removes unpaired UTF-16 surrogates and keeps emoji", () => {
  assert.equal(stripLoneSurrogates("abc"), "abc");
  assert.equal(stripLoneSurrogates("ok 👍 ș"), "ok 👍 ș");
  assert.equal(stripLoneSurrogates("a\uD800b"), "ab");
  assert.equal(stripLoneSurrogates("a\uDC00b"), "ab");
  assert.equal(stripLoneSurrogates("\uD800"), "");
  assert.equal(stripLoneSurrogates("x\uD83D"), "x"); // jumătate de emoji la coadă
  assert.equal(stripLoneSurrogates("\uDE00\uD83D"), ""); // ordine inversă: amândouă singure
  assert.equal(stripLoneSurrogates("\uD83D\uD83D\uDE00"), "😀"); // primul singur, apoi o pereche
  // ce rămâne trece prin JSON fără escape-uri \\ud8xx (pe care Postgres le refuză)
  const out = stripLoneSurrogates("hi\uD800 there\uDFFF👍");
  assert.equal(out, "hi there👍");
  assert.doesNotMatch(JSON.stringify(out), /\\ud[89a-f]/i);
  assert.ok(hasLoneSurrogate("a\uD800"));
  assert.ok(!hasLoneSurrogate("👍"));
  assert.equal(cpLength(stripLoneSurrogates("\uD800".repeat(5) + "a")), 1);
});
