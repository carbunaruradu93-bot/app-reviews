// Plafonul alertelor (app/api/notify) și surogatele fără pereche (app/api/feedback). npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ALERTS_PER_BUSINESS_DAY, ALERTS_PER_HOUR, DEFAULT_GLOBAL_ALERTS_PER_DAY, capDecision, capFailureReason, globalDailyCap } from "../lib/alert-cap.ts";
import { alertLang } from "../lib/alert-lang.ts";
import { cpLength, hasLoneSurrogate, stripLoneSurrogates } from "../lib/text.ts";

test("globalDailyCap: default 70, ALERT_GLOBAL_DAILY_CAP wins, legacy ALERTS_DAILY_CAP still read, junk ignored", () => {
  assert.equal(DEFAULT_GLOBAL_ALERTS_PER_DAY, 70);
  assert.equal(ALERTS_PER_HOUR, 15);
  assert.equal(ALERTS_PER_BUSINESS_DAY, 30);
  for (const raw of [undefined, "", " ", "0", "-5", "abc", "1.5", "1000000", "Infinity", "NaN"]) {
    assert.equal(globalDailyCap({ ALERT_GLOBAL_DAILY_CAP: raw }), 70, String(raw));
  }
  assert.equal(globalDailyCap({ ALERT_GLOBAL_DAILY_CAP: "400" }), 400);
  assert.equal(globalDailyCap({ ALERT_GLOBAL_DAILY_CAP: " 90 " }), 90);
  assert.equal(globalDailyCap({ ALERTS_DAILY_CAP: "40" }), 40); // numele vechi
  assert.equal(globalDailyCap({ ALERT_GLOBAL_DAILY_CAP: "500", ALERTS_DAILY_CAP: "40" }), 500);
  assert.equal(globalDailyCap({ ALERT_GLOBAL_DAILY_CAP: "junk", ALERTS_DAILY_CAP: "40" }), 40);
  assert.equal(globalDailyCap({}), 70);
});

test("capDecision (SEC-001): per row, per business per hour and per day, then the global breaker", () => {
  const L = { perHour: 15, perBusinessDay: 30, globalDay: 70 };
  const c = (o) => ({ forRow: 0, businessLastHour: 0, businessLastDay: 0, allLastDay: 0, ...o });
  assert.equal(capDecision(c({}), L), null);
  assert.equal(capDecision(c({ forRow: 1 }), L), "already_alerted");
  assert.equal(capDecision(c({ businessLastHour: 14, businessLastDay: 29, allLastDay: 69 }), L), null);
  assert.equal(capDecision(c({ businessLastHour: 15, businessLastDay: 15 }), L), "hourly_cap");
  assert.equal(capDecision(c({ businessLastHour: 3, businessLastDay: 30 }), L), "daily_cap");
  assert.equal(capDecision(c({ businessLastHour: 3, businessLastDay: 5, allLastDay: 70 }), L), "global_cap");
  // Izolare: o afacere care și-a consumat bugetul zilnic nu le oprește pe celelalte
  // (cât timp întrerupătorul global nu e atins, o altă afacere primește alerta)
  assert.equal(capDecision(c({ businessLastDay: 0, allLastDay: 30 }), L), null);
  // Primele 5 pe zi ale fiecărei afaceri trec și peste plafonul global, până la limita fermă (70 × 1.3 = 91)
  assert.equal(capDecision(c({ businessLastDay: 4, allLastDay: 90 }), L), null);
  assert.equal(capDecision(c({ businessLastDay: 0, allLastDay: 91 }), L), "global_cap");
});

test("capFailureReason: every cap skip is recorded in alert_failures, a duplicate is not", () => {
  assert.equal(capFailureReason("already_alerted"), null);
  assert.equal(capFailureReason("hourly_cap"), "cap:hourly_cap");
  assert.equal(capFailureReason("daily_cap"), "cap:daily_cap");
  assert.equal(capFailureReason("global_cap"), "cap:global_cap");
  for (const k of ["hourly_cap", "daily_cap", "global_cap"]) assert.ok(capFailureReason(k).length <= 300); // alert_failures.reason
});

test("notify route records cap skips before returning (no silent drop)", () => {
  const src = readFileSync(new URL("../app/api/notify/route.ts", import.meta.url), "utf8");
  const skipAt = src.indexOf("return ignored(skip)");
  const recordAt = src.indexOf("await recordFailure(sb, rec.business_id, rec.id, undefined, reason)");
  assert.ok(recordAt > 0 && skipAt > recordAt, "recordFailure must run before the cap skip returns");
  assert.match(src, /globalDailyCap\(process\.env\)/);
  assert.match(src, /alertLang\(owner\.user\?\.user_metadata\?\.lang, biz\.default_lang\)/);
});

test("alertLang (BUG-007): owner's dashboard language first, then the page language, then RO", () => {
  assert.equal(alertLang("en", null), "en");
  assert.equal(alertLang("en", "ro"), "en");
  assert.equal(alertLang("ro", "en"), "ro");
  assert.equal(alertLang(undefined, null), "ro");   // „Automatic” + preferință necunoscută → RO
  assert.equal(alertLang(undefined, "en"), "en");
  assert.equal(alertLang("de", undefined), "ro");    // valori necunoscute din user_metadata: ignorate
  assert.equal(alertLang({ lang: "en" }, "xx"), "ro");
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
