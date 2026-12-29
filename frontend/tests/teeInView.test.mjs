// (30 Dec 2026) phones: the whole tee above the half-height Assistant and "Where to print" panels
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { teeInView } from "../src/studio/teeInView.js";

// where a point of the uncovered view lands on the screen
const at = (v, w, h, [x, y]) => [(x - v.x) * v.scale, (y - v.y) * v.scale];

test("collar and hem are both above the panel, the tee stays in the middle and keeps its shape", () => {
  // width, height of the 3D view, pixels above the panel, collar, hem — as measured at 375 × 660, 360 × 640, 390 × 844
  for (const [w, h, free, top, bottom] of [[375, 533, 264, 83, 416], [360, 513, 255, 78, 402], [390, 717, 345, 150, 560], [375, 533, 325, 83, 416]]) {
    const v = teeInView({ width: w, height: h, free, top, bottom });
    const [x1, y1] = at(v, w, h, [w / 2, top]);
    const [x2, y2] = at(v, w, h, [w / 2, bottom]);
    assert.ok(y1 >= 13.9 && y2 <= free - 11.9, `${w}x${h}: ${y1}–${y2} of ${free}`);
    assert.ok(Math.abs(x1 - w / 2) < 0.01 && Math.abs(x2 - w / 2) < 0.01);
    assert.ok(v.scale > 0.5 && v.scale <= 1);
  }
});

test("never made bigger; nothing changes without a panel, with the keyboard up, or before the tee is there", () => {
  assert.equal(teeInView({ width: 390, height: 800, free: 700, top: 200, bottom: 400 }).scale, 1);
  for (const free of [null, undefined, 800, 60]) assert.equal(teeInView({ width: 390, height: 800, free, top: 200, bottom: 600 }), null);
  assert.equal(teeInView({ width: 390, height: 800, free: 400, top: 0, bottom: 0 }), null);
  assert.equal(teeInView({ width: 0, height: 800, free: 400, top: 200, bottom: 600 }), null);
});

test("the pictures for Review and orders are taken without it", () => {
  const room = fs.readFileSync(new URL("../src/studio/Room3D.jsx", import.meta.url), "utf8");
  const shot = room.slice(room.indexOf("snapshot(view) {"), room.indexOf("return url;"));
  assert.ok(shot.indexOf("camera.clearViewOffset()") < shot.indexOf("toDataURL"));
  assert.ok(shot.lastIndexOf("camera.setViewOffset(") > shot.indexOf("toDataURL"));
});
