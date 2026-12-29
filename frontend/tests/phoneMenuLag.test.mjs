// (29 Dec 2026) the owner: the page behind the open menu scrolled, Sign in was only inside the menu, and the phone lagged
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { money } from "../src/utils/money.js";

const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

// the built page's head, run in a small stand-in browser with its own clock
const browser = async () => {
  process.env.VITE_API_URL = "https://backend.example.test";
  const { default: config } = await import("../vite.config.js");
  const page = config({ command: "build", mode: "shop" }).plugins.flat().find((p) => p?.name === "identee-shop-page");
  const html = page.transformIndexHtml("<html><head></head><body></body></html>");
  let now = 1_000_000;
  const timers = [], on = {}, loaded = [];
  const put = (s) => loaded.push(new URL(s.src).hostname);
  const w = {
    location: { pathname: "/" },
    setTimeout: (f, ms) => timers.push({ f, at: now + ms }),
    addEventListener: (e, f) => (on[e] ||= []).push(f),
    Date: class extends Date { static now() { return now; } },
    document: { readyState: "loading", createElement: () => ({}), head: { appendChild: put }, getElementsByTagName: () => [{ parentNode: { insertBefore: put } }] },
  };
  w.window = w;
  const ctx = vm.createContext(w);
  for (const [, body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(body, ctx);
  const pass = (ms, each) => {
    for (const end = now + ms; now < end; ) {
      now += 100;
      each?.();
      for (const t of timers.splice(0)) t.at <= now ? t.f() : timers.push(t);
    }
  };
  return { html, loaded, pass, ctx, fire: (e) => (on[e] || []).forEach((f) => f({})) };
};
const GOOGLE = "www.googletagmanager.com", META = "connect.facebook.net";

test("Google and Meta wait for the page to load and for a quiet moment, one after the other; nothing they count is lost", async () => {
  const b = await browser();
  assert.doesNotMatch(b.html, /<script[^>]+src=/, "nothing loads by itself");
  b.pass(3000);
  assert.deepEqual(b.loaded, [], "not while the page is still loading");
  b.ctx.fbq("track", "AddToCart");
  b.ctx.document.readyState = "complete";
  b.fire("load");
  b.pass(3000, () => b.fire("scroll"));
  assert.deepEqual(b.loaded, [], "not while somebody is scrolling");
  b.pass(1500);
  assert.deepEqual(b.loaded, [], "a short stop isn't a pause");
  b.pass(400);
  assert.deepEqual(b.loaded, [GOOGLE]);
  b.pass(2000);
  assert.deepEqual(b.loaded, [GOOGLE, META]);
  assert.ok([...b.ctx.fbq.queue].some((q) => q[1] === "PageView") && [...b.ctx.fbq.queue].some((q) => q[1] === "AddToCart"));
  assert.ok(b.ctx.dataLayer.length >= 2);
});

test("somebody who never stops scrolling is still counted, and so is a page whose load never ends", async () => {
  const a = await browser();
  a.ctx.document.readyState = "complete";
  a.fire("load");
  a.pass(19000, () => a.fire("touchmove"));
  assert.deepEqual(a.loaded, []);
  a.pass(23000, () => a.fire("touchmove"));
  assert.deepEqual(a.loaded, [GOOGLE, META]);
  const b = await browser();
  b.pass(12500);
  assert.deepEqual(b.loaded, [GOOGLE, META]);
});

test("a job given later, when the page is quiet, runs too", async () => {
  const b = await browser();
  b.ctx.document.readyState = "complete";
  b.fire("load");
  b.pass(8000);
  let ran = 0;
  b.ctx.whenQuiet(() => (ran += 1));
  b.pass(3000);
  assert.equal(ran, 1);
});

test("the shop pages download the design room but don't start it; the page where the tee is picked does", () => {
  const routes = read("apps/shopRoutes.jsx");
  const preload = routes.slice(routes.indexOf("const PICK_PAGES"), routes.indexOf("const CustomerLayout"));
  assert.match(preload, /if \(!picking\) \{\s*whenQuiet\(downloadRoom\);\s*return undefined;/);
  assert.match(preload, /priority: "low"/);
  assert.match(preload, /pathname\.startsWith\("\/customize\/"\)\) loadStudio\(\)/);
});

test("the open menu scrolls by itself and holds the page behind it; Sign in and Sign out are in the bar", () => {
  const nav = read("components/Navbar.jsx");
  assert.match(nav, /useStillPage\(mobileOpen, menuRef\)/);
  const menu = nav.slice(nav.indexOf('className="nav-mobile-menu"'));
  assert.match(menu.slice(0, 500), /position: "fixed"[\s\S]*bottom: 0[\s\S]*overflowY: "auto"[\s\S]*overscrollBehavior: "contain"/);
  assert.match(nav, /className="navbar-phone-auth navbar-pill solid">\s*Sign in/);
  assert.match(nav, /A design you haven’t saved will be cleared/);
});

test("prices look the same as before", () => {
  for (const n of [0, 499, 699, 1299, 100000, 1234567.5, "799", null, undefined]) assert.equal(money(n), `₹${Number(n || 0).toLocaleString("en-IN")}`);
});
