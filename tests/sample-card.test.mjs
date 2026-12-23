// Cardul QR ilustrativ de pe / și /login: codul e real, scanabil și duce la domeniul din lib/site-config.ts. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { SAMPLE_QR_PATH, SAMPLE_QR_SIZE } from "../lib/sample-qr.ts";
import { APP_DOMAIN } from "../lib/site-config.ts";

test("the sample QR is the one qrcode.react draws for the app domain, with the 4-module quiet zone", () => {
  const svg = renderToStaticMarkup(createElement(QRCodeSVG, { value: APP_DOMAIN, level: "M", marginSize: 4 }));
  assert.ok(svg.includes(`d="${SAMPLE_QR_PATH}"`), "regenerate lib/sample-qr.ts");
  assert.ok(svg.includes(`viewBox="0 0 ${SAMPLE_QR_SIZE} ${SAMPLE_QR_SIZE}"`));
});
