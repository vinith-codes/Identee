// "Move it inside" for words wider than their area (phone check, 14 Dec 2026): the fix shrinks the letters and the room
// measures the words again keeping their middle (DesignRoomPage textBox: middle = x + width / 2). The fix must say the
// new width too — with the old, wider width kept, words 2.8× the area's width landed at x 93 %, off the area.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDesign } from "../src/studio/designCheck.js";

const positions = [{ key: "centre-front", label: "Centre Front", side: "front" }];
const opts = { fabricHex: "#F4F1EA", inkDefault: "#141110", cmOf: () => ({ wCm: 28, hCm: 32 }) };

// the room's textBox, with the words' width/height scaling with the letter size (as measureText does for one line)
const textBox = (el, before) => {
  const k = el.fontSizePct / before.fontSizePct;
  const width = before.width * k;
  const height = before.height * k;
  const cx = (el.x ?? 50) + (el.width ?? 0) / 2;
  const cy = (el.y ?? 20) + (el.height ?? 0) / 2;
  return { ...el, width, height, x: cx - width / 2, y: cy - height / 2 };
};

test("words far wider than the area: Move it inside shrinks them to fit and keeps them in the middle of the area", () => {
  const el = { id: "t1", type: "text", text: "CHENNAI KINGS", position: "centre-front", fontSizePct: 44.5, x: -89, y: 24, width: 278, height: 46.7, color: "#141110" };
  const issue = checkDesign([el], positions, opts).find((i) => i.kind === "outside");
  assert.ok(issue, "the check sees it hanging over");
  assert.equal(issue.fixLabel, "Move it inside");
  assert.equal(issue.measure, true);
  const fixed = textBox({ ...el, ...issue.patch }, el);
  assert.ok(fixed.x >= 0 && fixed.x + fixed.width <= 100, `x ${fixed.x.toFixed(1)}, width ${fixed.width.toFixed(1)}`);
  assert.ok(Math.abs(fixed.x + fixed.width / 2 - 50) < 2, `middle ${(fixed.x + fixed.width / 2).toFixed(1)} %`);
  assert.equal(checkDesign([fixed], positions, opts).filter((i) => i.kind === "outside").length, 0, "passes afterwards");
});

test("words only a little over the edge are moved, not shrunk", () => {
  const el = { id: "t2", type: "text", text: "HI", position: "centre-front", fontSizePct: 12, x: 80, y: 20, width: 30, height: 10, color: "#141110" };
  const issue = checkDesign([el], positions, opts).find((i) => i.kind === "outside");
  assert.equal(issue.patch.fontSizePct, undefined);
  assert.equal(issue.patch.width, undefined);
  const fixed = { ...el, ...issue.patch };
  assert.ok(fixed.x + fixed.width <= 100, `right edge ${fixed.x + fixed.width}`);
});
