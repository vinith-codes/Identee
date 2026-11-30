// Collection themes (1 Dec 2026): every value the admin or the AI sends is checked before the website draws it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bannerOf, cleanTheme, contrast, isShowing, publicTheme, safeUrl, themeChecks, todayIST, SECTIONS } from "../utils/shopTheme.js";

test("cleanTheme: an empty theme is complete and plain", () => {
  const t = cleanTheme({}, { name: "Ayyappa" });
  assert.equal(t.palette.bg, "#ffffff");
  assert.equal(t.font, "Poppins");
  assert.equal(t.words.headline, "Ayyappa");
  assert.deepEqual(t.order, SECTIONS);
  assert.equal(t.on.grid, true);
  assert.equal(t.banner.src, "plain");
  assert.deepEqual(t.where, { page: true, home: true, tee: false });
});

test("cleanTheme: only known fonts, patterns, cards and hex colours get through", () => {
  const t = cleanTheme({ font: "Comic Sans", pattern: "<script>", card: "x", effect: "rain", palette: { bg: "red", text: "#FFF", accent: "#12ab3" } });
  assert.equal(t.font, "Poppins");
  assert.equal(t.pattern, "none");
  assert.equal(t.card, "soft");
  assert.equal(t.effect, "none");
  assert.equal(t.palette.bg, "#ffffff");
  assert.equal(t.palette.text, "#ffffff"); // short hex made long
  assert.equal(t.palette.accent, "#15130f"); // broken hex → plain
});

test("cleanTheme: sections can be reordered and switched off, never lost; the tees always show", () => {
  const t = cleanTheme({ order: ["foot", "grid", "bogus", "grid"], on: { grid: false, story: true, offer: "yes" } });
  assert.deepEqual(t.order.slice(0, 2), ["foot", "grid"]);
  assert.equal(t.order.length, SECTIONS.length);
  assert.equal(t.on.grid, true);
  assert.equal(t.on.story, true);
  assert.equal(t.on.offer, false); // not a true/false → the default
});

test("cleanTheme: words are trimmed to size, badges from a list or 'a | b', coupon codes clean", () => {
  const t = cleanTheme({ words: { headline: "x".repeat(200), badges: "Soft cotton | Bright prints |  | Free shipping" }, offer: { code: "identee 10!", ends: "27-12-2026" } });
  assert.equal(t.words.headline.length, 60);
  assert.deepEqual(t.words.badges, ["Soft cotton", "Bright prints", "Free shipping"]);
  assert.equal(t.offer.code, "IDENTEE10");
  assert.equal(t.offer.ends, ""); // not a yyyy-mm-dd date
});

test("safeUrl: only this site's uploads or https addresses", () => {
  assert.equal(safeUrl("/uploads/shop-themes/a.jpg"), "/uploads/shop-themes/a.jpg");
  assert.equal(safeUrl("https://backend.identee.co.in/uploads/x.jpg"), "https://backend.identee.co.in/uploads/x.jpg");
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("data:image/png;base64,AAA"), "");
  assert.equal(safeUrl("/uploads/../../etc\"x"), "");
});

test("bannerOf: AI picture, own upload (falls back to the AI one) or plain", () => {
  const b = { aiUrl: "/uploads/shop-themes/ai.jpg", uploadUrl: "" };
  assert.equal(bannerOf(cleanTheme({ banner: { ...b, src: "ai" } })), "/uploads/shop-themes/ai.jpg");
  assert.equal(bannerOf(cleanTheme({ banner: { ...b, src: "upload" } })), "/uploads/shop-themes/ai.jpg");
  assert.equal(bannerOf(cleanTheme({ banner: { ...b, uploadUrl: "/uploads/shop-themes/me.jpg", src: "upload" } })), "/uploads/shop-themes/me.jpg");
  assert.equal(bannerOf(cleanTheme({ banner: { ...b, src: "plain" } })), "");
  assert.equal(publicTheme(cleanTheme({ banner: { ...b, src: "ai" } })).banner.url, "/uploads/shop-themes/ai.jpg");
});

test("isShowing: publish now, or only between the dates (India's date)", () => {
  const now = new Date("2026-12-01T20:00:00Z"); // 2 Dec in India
  assert.equal(todayIST(now), "2026-12-02");
  assert.equal(isShowing(null, now), false);
  assert.equal(isShowing({ live: null, schedule: { mode: "now" } }, now), false);
  assert.equal(isShowing({ live: {}, schedule: { mode: "now" } }, now), true);
  assert.equal(isShowing({ live: {}, schedule: { mode: "dates", from: "2026-12-02", to: "2026-12-02" } }, now), true);
  assert.equal(isShowing({ live: {}, schedule: { mode: "dates", from: "2026-12-03", to: "2027-01-14" } }, now), false);
  assert.equal(isShowing({ live: {}, schedule: { mode: "dates", from: "2026-11-16", to: "2026-12-01" } }, now), false);
});

test("themeChecks: unreadable colours stop Publish; long words and an ended offer only warn", () => {
  const good = cleanTheme({ palette: { bg: "#0c0d10", text: "#f5f2eb", muted: "#9d968d", accent: "#d99b26" }, seo: { title: "a", desc: "b" } });
  assert.ok(contrast("#000000", "#ffffff") > 20);
  assert.equal(themeChecks(good).filter((c) => !c.ok).length, 0);
  const unreadable = cleanTheme({ palette: { bg: "#ffffff", text: "#fff8ee", accent: "#ffffff" } });
  const hard = themeChecks(unreadable).filter((c) => c.hard && !c.ok).map((c) => c.key);
  assert.deepEqual(hard, ["text", "button"]);
  const ended = cleanTheme({ ...good, on: { offer: true }, offer: { text: "10% off", ends: "2026-11-30" }, words: { headline: "A heading that is far too long for a phone" } });
  const warn = themeChecks(ended, new Date("2026-12-01T06:00:00Z")).filter((c) => !c.ok);
  assert.deepEqual(warn.map((c) => c.key).sort(), ["headline", "offer"]);
  assert.ok(warn.every((c) => !c.hard));
});
