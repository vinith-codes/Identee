// The "How it works" video (25 Dec 2026): when it opens by itself, and that it can always be closed and watched again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { SEEN_KEYS, STEPS, filmToOpen, markSeen, playsByItself, wasSeen } from "../src/howitworks/videoRules.js";

const file = (path) => new URL(`../src/${path}`, import.meta.url);
const page = (path) => readFileSync(file(path), "utf8");
const store = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
const NEW = { seen: () => false, step: "fit", earlier: null };

test("a button that starts a tee opens its film every time, seen or not, unfinished tee or not", () => {
  const again = { seen: () => true, clicked: true, step: "fit", earlier: null };
  assert.equal(filmToOpen({ ...again, fresh: true }), "start");
  assert.equal(filmToOpen({ ...again, fresh: true, earlier: { pieces: 2 } }), "start");
  assert.equal(filmToOpen({ ...again, fresh: true, team: true }), "team");
  assert.equal(filmToOpen({ ...again, step: "design", fromShop: true }), "shop");
});

test("a saved design opened from the cart or My designs has no film, even in a new browser", () => {
  for (const seen of [() => true, () => false]) assert.equal(filmToOpen({ seen, clicked: true, saved: true, step: "fit", earlier: null }), null);
});

test("a refresh or Back (no button): only in a browser that never showed one", () => {
  for (const [film, room] of [["start", {}], ["shop", { fromShop: true, step: "design" }], ["team", { team: true }]]) {
    const s = store();
    const seen = (f) => wasSeen(f, s);
    assert.equal(filmToOpen({ ...NEW, ...room, seen }), film);
    markSeen(film, s);
    assert.ok(s.getItem(SEEN_KEYS[film]));
    assert.equal(filmToOpen({ ...NEW, ...room, seen }), null);
  }
  assert.equal(new Set(Object.values(SEEN_KEYS)).size, 3);
});

test("a refresh of a team order (its address no longer says team) doesn't open the other film", () => {
  const seen = (f) => f === "team";
  assert.equal(filmToOpen({ ...NEW, seen }), null);
  assert.equal(filmToOpen({ ...NEW, seen, clicked: true, fresh: true }), "start");
  assert.equal(filmToOpen({ ...NEW, seen, clicked: true, step: "design", fromShop: true }), "shop");
});

test("never in the way: designing already, an unfinished tee waiting, or here with a trend / Wall picture / idea", () => {
  assert.equal(filmToOpen({ ...NEW, step: "design" }), null);
  assert.equal(filmToOpen({ ...NEW, step: "design", team: true }), null);
  assert.equal(filmToOpen({ ...NEW, earlier: { pieces: 2 } }), null);
  assert.equal(filmToOpen({ ...NEW, earlier: { pieces: 2 }, team: true }), null);
  assert.equal(filmToOpen({ ...NEW, busyWith: true }), null);
  assert.equal(filmToOpen({ ...NEW, busyWith: true, fromShop: true }), null);
  assert.equal(filmToOpen({ ...NEW, busyWith: true, clicked: true, fresh: true }), null);
});

test("a browser that keeps nothing doesn't get it on every visit", () => {
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(wasSeen("start", broken), true);
  assert.doesNotThrow(() => markSeen("start", broken));
});

test("less movement or less data asked for: it waits for a tap", () => {
  const win = (reduce, saveData) => ({ matchMedia: () => ({ matches: reduce }), navigator: { connection: { saveData } } });
  assert.equal(playsByItself(win(false, false)), true);
  assert.equal(playsByItself(win(true, false)), false);
  assert.equal(playsByItself(win(false, true)), false);
  assert.equal(playsByItself({}), true);
});

test("the window: silent, with a cross, Back and Esc; the room, the home page and the team page can open it again", () => {
  const w = page("howitworks/HowItWorks.jsx");
  for (const part of ["useBackClose(onScreen, onClose)", 'aria-label="Close the video"', '"Escape"', "playsInline", "v.muted = true"]) assert.ok(w.includes(part), part);
  assert.equal(page("studio/DesignRoomPage.jsx").match(/<HowItWorksButton/g).length, 2);
  assert.ok(page("components/home/HomeSections.jsx").includes("Watch how it works"));
  assert.ok(page("pages/TeamOrdersPage.jsx").includes("Watch how it works"));
  assert.ok(page("pages/ReadyDesignPage.jsx").includes("customizeTee: true"));
  assert.deepEqual(Object.fromEntries(Object.entries(STEPS).map(([k, v]) => [k, v.length])), { start: 8, shop: 7, team: 6 });
  for (const list of Object.values(STEPS)) assert.ok(list.some((x) => x.startsWith("Or ask the Assistant")));
});

test("every video is there and small enough for a phone", () => {
  for (const name of ["how-it-works", "customize-shop-tee", "team-order"]) {
    for (const k of ["phone", "laptop"]) {
      assert.ok(existsSync(file(`assets/videos/${name}-${k}.jpg`)), `${name} ${k}`);
      const mb = statSync(file(`assets/videos/${name}-${k}.mp4`)).size / 1048576;
      assert.ok(mb > 0.2 && mb < 3.5, `${name} ${k}: ${mb.toFixed(1)} MB`);
    }
  }
});
