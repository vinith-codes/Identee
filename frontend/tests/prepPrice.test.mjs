// Prepare for print's price (18 Nov 2026): VF-2026-0083's owl showed "about ₹4.5" (one Topaz unit) but was billed
// 3 units, ₹13.5 — the price now follows the picture's size the way the server enlarges it.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { copiesFirst, prepAsk, prepEstimate, prepPriceWords, sentCm, topazFactor, topazUnitsFor } from "../src/utils/prepPrice.js";

const topaz = { choice: "topaz", priceInr: 4.5, topazPricePerUnitInr: 4.5 };

test("Topaz units: Replicate's listed sizes, and the real bills of 67 MP and 68 MP (3 units)", () => {
  for (const [mp, u] of [[12, 1], [24, 1], [36, 2], [48, 2], [60, 3], [67.1, 3], [68.4, 3], [96, 4], [132, 5], [168, 6], [336, 11], [512, 17]]) assert.equal(topazUnitsFor(mp), u, `${mp} MP`);
  assert.equal(topazFactor(1.5), 2);
  assert.equal(topazFactor(3), 4);
  assert.equal(topazFactor(5), 6);
});

test("the owl of VF-2026-0083: 3712×4608 at 23.7 cm → 1.5×, Topaz 2× = 68 MP → 3 units → ₹13.5 (the real bill)", () => {
  const est = prepEstimate({ width: 3712, height: 4608, printCm: 23.7, enlarger: topaz });
  assert.deepEqual(est, { inr: 13.5, units: 3, keep: 1.5 });
  assert.equal(prepPriceWords(est, topaz), "about ₹13.5");
});

test("a 4K square at a small print: Topaz 2× of 4096² = 67 MP → 3 units (the 16 Nov bill)", () => {
  assert.equal(prepEstimate({ width: 4096, height: 4096, printCm: 25, enlarger: topaz }).units, 3);
});

test("under 4K: worked out on the AI's 4K copy (about 16.8 MP, same shape)", () => {
  const small = prepEstimate({ width: 1024, height: 1024, printCm: 28, copyFirst: true, enlarger: topaz });
  const asCopy = prepEstimate({ width: 4099, height: 4099, printCm: 28, enlarger: topaz });
  assert.equal(small.units, asCopy.units);
  assert.ok(small.keep < 2.5);
});

test("already big enough: not enlarged, nothing to pay; Real-ESRGAN: its one price; test enlarger: free", () => {
  const big = prepEstimate({ width: 8000, height: 8000, printCm: 10, enlarger: topaz });
  assert.equal(big.inr, 0);
  assert.equal(prepPriceWords(big, topaz), "free — no enlarging needed");
  assert.equal(prepEstimate({ width: 3712, height: 4608, printCm: 23.7, enlarger: { choice: "real-esrgan", priceInr: 1 } }).inr, 1);
  assert.equal(prepPriceWords(null, { mock: true }), "free (test)");
  assert.equal(prepPriceWords(null, topaz), "about ₹4.5+"); // still measuring
  assert.equal(prepEstimate({ width: 0, height: 0, printCm: 20, enlarger: topaz }), null);
});

test("the admin window uses the per-picture price on the button, its question, Prepare all and Send", () => {
  const src = fs.readFileSync(new URL("../src/pages/admin/OrderDesignsModal.jsx", import.meta.url), "utf8");
  assert.match(src, /prepPriceWords\(prepEstimate\(\{ width: px\?\.w, height: px\?\.h, printCm, copyFirst, enlarger \}\), enlarger\)/);
  assert.match(src, /prepare\(index, printCm, copyFirst \? long : 0, prepPrice\)/);
  assert.match(src, /It costs \$\{prepCost\(todo\)\}/);
  assert.doesNotMatch(src, /prepPrice \* notReady\.length/);
});

// (25 Dec 2026) the real pictures of VF-2026-0092
const aiCopy = { on: true, fourK: 3840, sharpDpi: 600, priceInr: 8.7 };
const el = { src: "/uploads/ai-designs/a.png" };
test("the 4K copy is not paid for when the picture already has 600 DPI at its print size", () => {
  const badge = { width: 3810, height: 3836, printCm: 8.28 };
  assert.equal(copiesFirst({ aiCopy, el, ...badge }), false);
  assert.equal(prepEstimate({ ...badge, copyFirst: false, enlarger: topaz }).inr, 0);
  assert.equal(copiesFirst({ aiCopy, el, width: 2655, height: 3128, printCm: 31.9 }), true); // 211 DPI: still copied
  assert.equal(copiesFirst({ aiCopy, el, width: 2400, height: 2400, printCm: 10.16 }), true); // sent as 10.2 cm: 598 DPI
  assert.equal(copiesFirst({ aiCopy, el, width: 2410, height: 2400, printCm: 10.16 }), false);
});
test("an older server (no sharpDpi) still copies, so its price is still shown", () => {
  assert.equal(copiesFirst({ aiCopy: { on: true, fourK: 3840 }, el, width: 3810, height: 3836, printCm: 8.28 }), true);
});
test("no copy: 4K already, setting off, copy made, the admin's no, not measured yet; no print size: copied as before", () => {
  const p = { width: 1000, height: 1000, printCm: 20 };
  assert.equal(copiesFirst({ aiCopy, el, ...p }), true);
  assert.equal(copiesFirst({ aiCopy, el, ...p, height: 3840 }), false);
  assert.equal(copiesFirst({ aiCopy: { ...aiCopy, on: false }, el, ...p }), false);
  assert.equal(copiesFirst({ aiCopy, el: { ...el, printSrc: "/x" }, ...p }), false);
  assert.equal(copiesFirst({ aiCopy, el: { ...el, aiCopyOff: true }, ...p }), false);
  assert.equal(copiesFirst({ aiCopy, el, printCm: 20 }), false);
  assert.equal(copiesFirst({ aiCopy, el, ...p, printCm: 0 }), true);
  assert.equal(copiesFirst({ aiCopy: undefined, el, ...p }), false);
  assert.equal(sentCm(8.28), 8.3);
});
test("the question: free and only the edge for a sharp picture, its price for one that is enlarged", () => {
  const free = prepPriceWords({ inr: 0 }, topaz);
  assert.match(prepAsk(free, false), /It is free: .*only given its vector edge/);
  assert.doesNotMatch(prepAsk(free, false) + prepAsk(free, true), /costs free|it is enlarged/);
  assert.match(prepAsk(free, true), /After its 4K copy it needs no enlarging/);
  assert.equal(prepAsk("about ₹13.5", true), "Prepare this picture for print? It costs about ₹13.5: it is enlarged on the graphics-card service and given its vector edge (about 1–3 minutes).");
});
