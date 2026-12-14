// (14 Dec 2026) Group fb of the review's medium fixes, website side:
// - garment set-up "Print areas": 4XL / 5XL (and kids' sizes) are drawn at the size the server prints them;
// - Admin → IDENTEE Wall "Show more" starts where the shown list ends, so nothing is skipped after approving.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chartBig, chartSizeCm, onSheet } from "../src/utils/fbChartSizes.js";
import { addNew, nextPageFor } from "../src/utils/fbModerationPages.js";

const chart = [
  { size: "S", chest: 40 },
  { size: "3XL", chest: 50 },
  { size: "4XL", chest: 52 },
  { size: "5XL", chest: 54 },
  { size: "4-6", chest: 26 },
];

test("print areas: 4XL / 5XL take the 3XL size, a kids' size the S size scaled by its chest", () => {
  assert.ok(onSheet("3XL") && !onSheet("4XL"));
  assert.deepEqual(chartSizeCm("4XL", chart, [32, 40], [24, 32]), [32, 40]);
  assert.deepEqual(chartSizeCm("5XL", chart, [32, 40], [24, 32]), [32, 40]);
  assert.deepEqual(chartSizeCm("4-6", chart, [32, 40], [24, 32]), [16, 21]); // 26/40 of S
  assert.equal(chartBig("4-6", chart).big, false);
  // no chart row: treated as a big size (the server leaves it out; the preview falls back to 3XL, never M–XL)
  assert.deepEqual(chartSizeCm("6XL", chart, [32, 40], [24, 32]), [32, 40]);
});

test("wall moderation: the next page starts at the first design not shown yet", () => {
  // 24 shown, 10 approved → 14 still shown: page 1 of the new list holds them plus the 10 that moved up
  assert.equal(nextPageFor(14, 24), 1);
  assert.equal(nextPageFor(24, 24), 2);
  assert.equal(nextPageFor(0, 30), 1);
  const shown = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(addNew(shown, [{ id: "b" }, { id: "c" }]).map((x) => x.id), ["a", "b", "c"]);
});
