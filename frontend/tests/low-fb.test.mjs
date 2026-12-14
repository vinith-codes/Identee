// (14 Dec 2026) Group fb of the review's low fixes, admin pages (utils/fbAdminLow.js):
// - Manage the shop → Collections keeps the admin's unsaved edits when the list loads again after a bulk action;
// - AI money adds up to paise (no "₹0.30000000000000004");
// - the Products list shows only the newest request's answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addRupees, keepCollectionEdits, latestOnly } from "../src/utils/fbAdminLow.js";

const row = (key, extra = {}) => ({ key, title: key, inShop: 2, out: 0, ids: [`${key}1`, `${key}2`], picture: null, name: "", text: "", home: false, ...extra });

test("collections: no unsaved edits → the fresh rows as they are", () => {
  const old = [row("a"), row("b")];
  const fresh = [row("a", { inShop: 0, out: 2 }), row("b")];
  assert.equal(keepCollectionEdits(old, old, fresh), fresh);
});

test("collections: unsaved names, lines, home ticks and order survive a bulk action; counts are fresh", () => {
  const old = [row("a"), row("b"), row("c")];
  const edited = [row("c", { name: "Comics" }), row("a", { text: "Our first", home: true }), row("b")];
  const fresh = [row("a", { inShop: 0, out: 2 }), row("b", { inShop: 1, out: 1 }), row("c"), row("d")];
  const out = keepCollectionEdits(edited, old, fresh);
  assert.deepEqual(out.map((r) => r.key), ["c", "a", "b", "d"]); // the admin's order, the new one at the end
  assert.equal(out[0].name, "Comics");
  assert.equal(out[1].text, "Our first");
  assert.equal(out[1].home, true);
  assert.equal(out[1].inShop, 0); // "Take out" shows at once
  assert.equal(out[1].out, 2);
});

test("collections: a collection deleted for good drops out of the edited list", () => {
  const old = [row("a"), row("b")];
  const edited = [row("b", { name: "B" }), row("a")];
  const out = keepCollectionEdits(edited, old, [row("a")]);
  assert.deepEqual(out.map((r) => r.key), ["a"]);
});

test("AI money: added and rounded to paise", () => {
  assert.equal(addRupees(0.1, 0.2), 0.3);
  assert.equal(addRupees(undefined, 0.2), 0.2);
  assert.equal(addRupees("0.25", "1.5"), 1.75); // numbers sent as text still add
  assert.equal(String(addRupees(0.7, 0.1)), "0.8");
});

test("products list: an older answer that arrives last is ignored", () => {
  const start = latestOnly();
  const first = start(); // "All"
  const second = start(); // "Low stock", pressed quickly after
  assert.equal(second(), true);
  assert.equal(first(), false);
  const third = start();
  assert.equal(second(), false);
  assert.equal(third(), true);
});
