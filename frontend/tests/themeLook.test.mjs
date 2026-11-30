// utils/themeLook.js — the collection theme's page check (1 Dec 2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, contrast, daysLeft, themeChecks } from "../src/utils/themeLook.js";
import { cleanTheme, themeChecks as serverChecks } from "../../server/utils/shopTheme.js";

test("contrast: black on white is 21, same colour is 1", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  assert.equal(contrast("#777777", "#777777"), 1);
});

test("every ready-made look passes the hard readability checks", () => {
  for (const p of PRESETS) {
    const t = cleanTheme({ ...p, banner: { src: "plain" } }, { name: "Test" });
    const bad = themeChecks(t).filter((c) => c.hard && !c.ok);
    assert.deepEqual(bad, [], p.name);
  }
});

test("the website's page check says the same as the server's", () => {
  const t = cleanTheme({ palette: { bg: "#ffffff", text: "#eeeeee", accent: "#fefefe" }, words: { headline: "x".repeat(40) } }, { name: "Test" });
  const now = new Date("2026-12-01T06:00:00Z");
  const web = themeChecks(t, now).map((c) => [c.key, c.ok, c.hard]);
  const server = serverChecks(t, now).map((c) => [c.key, c.ok, c.hard]);
  assert.deepEqual(web, server);
  assert.ok(web.some(([k, ok]) => k === "text" && !ok));
  assert.ok(web.some(([k, ok]) => k === "headline" && !ok));
});

test("offer days left (India time): ends today = 1, ended = 0, no date = no countdown", () => {
  const now = new Date("2026-12-01T06:00:00Z");
  assert.equal(daysLeft("2026-12-01", now), 1);
  assert.equal(daysLeft("2026-11-30", now), 0);
  assert.equal(daysLeft("", now), Infinity);
});

test("fabric or quality claims get a reminder (never a block), on the website and the server alike", () => {
  const t = cleanTheme({ words: { badges: ["100% Breathable Cotton", "Printed one by one"] } }, { name: "Test" });
  const web = themeChecks(t).find((c) => c.key === "claims");
  assert.equal(web.ok, false);
  assert.equal(web.hard, false);
  assert.equal(serverChecks(t).find((c) => c.key === "claims").ok, false);
  const fine = cleanTheme({ words: { badges: ["Add your name", "Printed one by one"] } }, { name: "Test" });
  assert.equal(themeChecks(fine).find((c) => c.key === "claims").ok, true);
});
