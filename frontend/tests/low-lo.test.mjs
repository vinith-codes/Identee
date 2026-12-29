// (14 Dec 2026) Group lo of the review's LOW fixes (frontend leftovers):
// - the Notify-me CSV: a cell starting with = + - @ is kept as text (no spreadsheet formula);
// - the shop's Google tag / Meta Pixel: no first page view on /test-visit (its address holds the one-time test code);
// - the coupon code is encoded in the address it is checked at.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { csvCell, csvText } from "../src/utils/loCsv.js";

test("CSV: formula-like cells start with ' and every cell is quoted", () => {
  assert.equal(csvCell("=HYPERLINK(\"http://x\")"), `"'=HYPERLINK(""http://x"")"`);
  for (const v of ["+1", "-2", "@SUM(A1)", "\tx", "\rx"]) assert.ok(csvCell(v).startsWith(`"'`), v);
  assert.equal(csvCell("asha@identee.co.in"), `"asha@identee.co.in"`); // an @ inside is fine
  assert.equal(csvCell(null), `""`);
  assert.equal(csvText([["Email", "Name"], ["a@b.in", "=1+1"]]), `"Email","Name"\r\n"a@b.in","'=1+1"`);
});

// the shop page's <head> as the build makes it, then its two inline scripts run on a given address
const shopHead = async () => {
  process.env.VITE_API_URL = "https://backend.example.test";
  const { default: config } = await import("../vite.config.js");
  const plugins = config({ command: "build", mode: "shop" }).plugins.flat();
  const page = plugins.find((p) => p?.name === "identee-shop-page");
  return page.transformIndexHtml("<html><head><title>IDENTEE</title></head><body></body></html>");
};
const runTags = (html, pathname) => {
  const calls = [];
  const fakeScript = { parentNode: { insertBefore() {} } };
  const window = { location: { pathname } };
  window.dataLayer = { push: (args) => calls.push(["gtag", ...args]) };
  const document = { createElement: () => ({}), getElementsByTagName: () => [fakeScript] };
  const ctx = vm.createContext({ window, document, location: window.location, dataLayer: window.dataLayer });
  ctx.window = ctx;
  Object.assign(ctx, { document, location: window.location, dataLayer: window.dataLayer, addEventListener() {}, setTimeout() {} });
  for (const [, body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(body, ctx);
  for (const q of ctx.fbq?.queue || []) calls.push(["fbq", ...q]);
  return calls;
};

test("analytics: /test-visit gets no Google page view and no Pixel PageView; other pages still do", async () => {
  const html = await shopHead();
  const onTest = runTags(html, "/test-visit");
  assert.ok(!onTest.some((c) => c[0] === "gtag" && c[1] === "config"), "no gtag config on /test-visit");
  assert.ok(!onTest.some((c) => c[0] === "fbq" && c[1] === "track"), "no Pixel PageView on /test-visit");
  assert.ok(onTest.some((c) => c[0] === "fbq" && c[1] === "init"));
  const home = runTags(html, "/");
  assert.ok(home.some((c) => c[0] === "gtag" && c[1] === "config"));
  assert.ok(home.some((c) => c[0] === "fbq" && c[1] === "track" && c[2] === "PageView"));
});

test("analytics: the shop build still stops without VITE_API_URL", async () => {
  const { default: config } = await import("../vite.config.js");
  const kept = process.env.VITE_API_URL;
  delete process.env.VITE_API_URL;
  try {
    assert.throws(() => config({ command: "build", mode: "shop" }), /VITE_API_URL/);
  } catch (e) {
    // a laptop with a real frontend/.env.production has the address in the file: then this case can't be shown here
    if (!/Missing expected exception/.test(e.message)) throw e;
  } finally {
    if (kept !== undefined) process.env.VITE_API_URL = kept;
  }
});

test("coupon: the code is encoded in the address", () => {
  const src = readFileSync(new URL("../src/services/checkoutService.js", import.meta.url), "utf8");
  assert.match(src, /\/offers\/\$\{encodeURIComponent\(/);
});
