// (14 Dec 2026) A phone photo taken sideways (EXIF orientation 5–8) is measured the way it is shown, so the code
// that reads its turned pixels reads rows of the right width (Prepare for print scrambled such photos).
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { uprightMeta } from "../utils/uprightMeta.js";

const photo = (orientation) =>
  sharp({ create: { width: 40, height: 20, channels: 3, background: "#c9a24b" } })
    .jpeg()
    .withMetadata({ orientation })
    .toBuffer();

test("a sideways phone photo is measured as shown; its turned pixels have that size", async () => {
  for (const o of [5, 6, 7, 8]) {
    const buf = await photo(o);
    const m = await uprightMeta(buf);
    const { info } = await sharp(buf).rotate().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([m.width, m.height], [20, 40], `orientation ${o}`);
    assert.deepEqual([info.width, info.height], [m.width, m.height], `orientation ${o}: matches the turned pixels`);
  }
});

test("a photo that isn't sideways keeps its size", async () => {
  for (const o of [1, 2, 3, 4]) {
    const m = await uprightMeta(await photo(o));
    assert.deepEqual([m.width, m.height], [40, 20], `orientation ${o}`);
  }
  const png = await sharp({ create: { width: 30, height: 10, channels: 4, background: "#000" } }).png().toBuffer();
  const m = await uprightMeta(png);
  assert.deepEqual([m.width, m.height], [30, 10]);
});
