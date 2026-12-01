// The Halftone style (1 Dec 2026): the customer's words, and the dots made from a smooth design.
import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { halftoneDesign, halftoneOptions, unmixKeyFringe, wantsHalftone, withoutHalftoneWords, HALFTONE_STYLE } from "../services/halftoneArt.js";
import { AI_STYLES, PHOTO_STYLES, PLAIN_AI_STYLES } from "../services/aiImageService.js";
import { halftoneSteps } from "../controllers/assistantController.js";

const W = 600;
const H = 400;
// a test design on a clear background: a solid block (left), a smooth fade (middle), a 3 px line (right) — in cream:
// the light parts of a design print solid on a dark tee
async function testDesign(colour = [250, 240, 215]) {
  const px = Buffer.alloc(W * H * 4);
  for (let y = 40; y < 360; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      let k = 0; // how strong the colour is here
      if (x >= 20 && x < 160) k = 1;
      else if (x >= 200 && x < 480) k = (x - 200) / 280; // the fade: 0 → 1
      else if (x >= 530 && x < 533) k = 1; // the thin line
      else continue;
      px[i] = Math.round(colour[0] * k);
      px[i + 1] = Math.round(colour[1] * k);
      px[i + 2] = Math.round(colour[2] * k);
      px[i + 3] = 255;
    }
  }
  return sharp(px, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
}
const pixels = async (buf) => (await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
const alphaAt = (data, x, y) => data[(y * W + x) * 4 + 3];

test("halftone words: asked for, asked to go, or not said", () => {
  assert.equal(wantsHalftone("a lion in halftone"), true);
  assert.equal(wantsHalftone("Half-tone portrait please"), true);
  assert.equal(wantsHalftone("half tone dots"), true);
  assert.equal(wantsHalftone("remove the halftone"), false);
  assert.equal(wantsHalftone("no halftone, just flat colours"), false);
  assert.equal(wantsHalftone("a lion with a crown"), null);
  assert.equal(wantsHalftone("halftones"), true);
  assert.equal(wantsHalftone("halftoned"), null); // (not the word)
});

test("the AI is not told 'halftone' (it draws its own uneven dots); a request that is only the word stays as it is", () => {
  assert.equal(withoutHalftoneWords("a lion in halftone style"), "a lion");
  assert.equal(withoutHalftoneWords("halftone portrait of a tiger, gold ink"), "portrait of a tiger, gold ink");
  assert.equal(withoutHalftoneWords("my bike with half-tone dots on black"), "my bike on black");
  assert.equal(withoutHalftoneWords("halftone"), "halftone");
  // (the first real run: the Assistant's own words asked for "dot shading" too)
  assert.equal(withoutHalftoneWords("A fierce roaring tiger face, rendered in classic halftone screen-print dot shading"), "A fierce roaring tiger face");
  assert.equal(withoutHalftoneWords("a skull, dot shading, gold"), "a skull, gold");
  assert.equal(withoutHalftoneWords("an eagle in bold comic dots"), "an eagle");
  assert.equal(withoutHalftoneWords("a polka dot dress girl in halftone"), "a polka dot dress girl"); // (a dot that is part of the subject stays)
});

test("the customer's words set the dots: one colour, the ink, big or fine dots", () => {
  assert.deepEqual(halftoneOptions("a lion in halftone"), { mode: "colour", scale: 1, ink: null });
  assert.equal(halftoneOptions("one colour halftone").mode, "one");
  assert.equal(halftoneOptions("black and white halftone").mode, "one");
  assert.equal(halftoneOptions("black and white halftone").ink, null); // (the tee decides: light ink on dark, black on light)
  assert.deepEqual(halftoneOptions("single colour halftone in gold").ink, [212, 175, 55]);
  assert.deepEqual(halftoneOptions("monochrome cream halftone").ink, [242, 233, 210]);
  assert.equal(halftoneOptions("halftone with big dots").scale, 1.6);
  assert.equal(halftoneOptions("fine dots halftone").scale, 0.65);
});

test("every pixel is fully solid or fully clear; solid stays solid, the fade becomes dots, the thin line stays whole", async () => {
  const out = await halftoneDesign(await testDesign(), { teeIsDark: true, words: "halftone" });
  assert.equal(out.width, W);
  assert.equal(out.height, H);
  assert.ok(out.dots > 0, "the fade was dotted");
  const d = await pixels(out.buffer);
  for (let p = 3; p < d.length; p += 4) assert.ok(d[p] === 0 || d[p] === 255, "no soft pixels");
  // the solid block: all ink
  for (let y = 50; y < 350; y += 7) for (let x = 25; x < 155; x += 7) assert.equal(alphaAt(d, x, y), 255);
  // the thin line: whole, top to bottom
  for (let y = 41; y < 359; y++) assert.ok(alphaAt(d, 530, y) + alphaAt(d, 531, y) + alphaAt(d, 532, y) > 0, `line broken at y ${y}`);
  // the fade: more ink as it gets stronger (counted in four bands)
  const band = (x0, x1) => {
    let on = 0;
    for (let y = 60; y < 340; y++) for (let x = x0; x < x1; x++) if (alphaAt(d, x, y)) on++;
    return on / ((x1 - x0) * 280);
  };
  const b = [band(210, 270), band(270, 330), band(330, 390), band(390, 470)];
  assert.ok(b[0] < b[1] && b[1] < b[2] && b[2] < b[3], `ink grows along the fade: ${b.map((v) => v.toFixed(2))}`);
  assert.ok(b[0] < 0.3 && b[3] > 0.7, "faint end mostly tee, strong end mostly ink");
  // the background stays clear
  assert.equal(alphaAt(d, 300, 10), 0);
  assert.equal(alphaAt(d, 300, 390), 0);
});

test("colour mode keeps the colour at full strength in the dots; one-colour mode prints one ink only", async () => {
  const src = await testDesign([255, 200, 40]);
  const colour = await pixels((await halftoneDesign(src, { teeIsDark: true, words: "halftone" })).buffer);
  // a dot in the faint part is the full gold, not a dark muddy gold
  let seen = 0;
  for (let y = 60; y < 340; y++) {
    for (let x = 230; x < 300; x++) {
      const i = (y * W + x) * 4;
      if (!colour[i + 3]) continue;
      seen++;
      assert.ok(Math.max(colour[i], colour[i + 1], colour[i + 2]) >= 250, "full-strength ink");
    }
  }
  assert.ok(seen > 0);
  const one = await pixels((await halftoneDesign(src, { teeIsDark: true, words: "one colour halftone in cream" })).buffer);
  const inks = new Set();
  for (let p = 0; p < one.length; p += 4) if (one[p + 3]) inks.add(`${one[p]},${one[p + 1]},${one[p + 2]}`);
  assert.deepEqual([...inks], ["242,233,210"]);
  // on a light tee, one colour = black ink, and the DARK parts carry it
  const light = await pixels((await halftoneDesign(src, { teeIsDark: false, words: "black and white halftone" })).buffer);
  const lightInks = new Set();
  for (let p = 0; p < light.length; p += 4) if (light[p + 3]) lightInks.add(`${light[p]},${light[p + 1]},${light[p + 2]}`);
  assert.deepEqual([...lightInks], ["17,17,17"]);
});

test("big dots are bigger than fine dots", async () => {
  const src = await testDesign();
  const big = await halftoneDesign(src, { teeIsDark: true, words: "big dots" });
  const fine = await halftoneDesign(src, { teeIsDark: true, words: "fine dots" });
  // fewer, bigger dots: fewer separate ink spots across the fade
  const spots = async (buf) => {
    const d = await pixels(buf);
    let n = 0;
    for (let x = 200; x < 480; x++) if (alphaAt(d, x, 200) && !alphaAt(d, x - 1, 200)) n++;
    return n;
  };
  assert.ok((await spots(big.buffer)) < (await spots(fine.buffer)));
});

test("Halftone is a style for drawings and for photos, but not in the admin's Studio / collection maker (they don't make dots)", () => {
  assert.ok(AI_STYLES[HALFTONE_STYLE]);
  assert.ok(PHOTO_STYLES[HALFTONE_STYLE]);
  assert.ok(!PLAIN_AI_STYLES[HALFTONE_STYLE]);
  assert.equal(Object.keys(PLAIN_AI_STYLES).length, Object.keys(AI_STYLES).length - 1);
  assert.match(AI_STYLES[HALFTONE_STYLE], /no dots/i);
});

test("the customer typed halftone: every picture the Assistant's answer makes is a Halftone one", () => {
  const answer = {
    reply: "Here you go",
    steps: [
      { type: "concepts", concepts: [{ title: "A", style: "Cartoon" }, { title: "B", style: "Realistic" }] },
      { type: "draw", subject: "a lion", style: "Bold mascot" },
      { type: "photos", items: [{ photo: 1, job: "art", style: "Cartoon" }, { photo: 2, job: "photo", style: null }, { photo: 3, job: "inspired", style: "Anime" }] },
      { type: "edit", message: "make the text gold" },
    ],
  };
  const out = halftoneSteps(answer, "make my bike in halftone");
  assert.deepEqual(out.steps[0].concepts.map((c) => c.style), ["Halftone", "Halftone"]);
  assert.equal(out.steps[1].style, "Halftone");
  assert.deepEqual(out.steps[2].items.map((i) => i.style), ["Halftone", null, "Halftone"]);
  assert.deepEqual(out.steps[3], answer.steps[3]);
  // not said: unchanged
  assert.equal(halftoneSteps(answer, "make my bike look cool"), answer);
  assert.equal(halftoneSteps(answer, "no halftone please"), answer);
});

// --- the pink edge (1 Dec 2026): a glow the AI painted as a fade into its magenta background ---
const GREEN = [62, 252, 22];
const KEY = [255, 0, 255];
const pinkish = (d, i) => d[i + 3] > 0 && Math.min(d[i], d[i + 2]) - d[i + 1] > 24;
// a cut-out as the real one came: a green block, then a fade from green into magenta that the cut-out cleared only
// where it was nearly plain magenta (from 65% on); `extra` paints more parts. With a little grain, as a picture has.
function glowCutOut(extra = () => null) {
  const GW = 700;
  const GH = 500;
  const px = Buffer.alloc(GW * GH * 4);
  for (let y = 60; y < 440; y++) {
    for (let x = 0; x < GW; x++) {
      const i = (y * GW + x) * 4;
      let c = extra(x, y);
      if (!c && x >= 250 && x < 350) c = GREEN;
      if (!c && x >= 350 && x < 450) {
        const t = (x - 350) / 100;
        if (t > 0.65) continue;
        c = GREEN.map((v, k) => v * (1 - t) + KEY[k] * t);
      }
      if (!c) continue;
      const grain = ((x * 7 + y * 13) % 5) - 2;
      for (let k = 0; k < 3; k++) px[i + k] = Math.min(255, Math.max(0, Math.round(c[k] + grain)));
      px[i + 3] = 255;
    }
  }
  return { px, GW, GH, at: (x, y) => (y * GW + x) * 4 };
}

test("a glow that fades into the magenta background: the magenta is taken out, the glow fades to the tee, no pink ink", async () => {
  const { px, GW, GH, at } = glowCutOut();
  const before = Buffer.from(px);
  let pinkBefore = 0;
  for (let i = 0; i < px.length; i += 4) if (pinkish(px, i)) pinkBefore++;
  assert.ok(pinkBefore > 3000, "the test picture has a pink edge");

  assert.ok(unmixKeyFringe(px, GW, GH) > 5000);
  let pinkAfter = 0;
  for (let i = 0; i < px.length; i += 4) if (pinkish(px, i)) pinkAfter++;
  assert.equal(pinkAfter, 0, "no pink-tinted pixel is left");
  // half-way down the fade: the glow's own green again, about half see-through
  const mid = at(400, 250);
  assert.ok(px[mid + 1] > px[mid] + 120 && px[mid + 1] > px[mid + 2] + 120, `green again: ${[...px.subarray(mid, mid + 3)]}`);
  assert.ok(px[mid + 3] > 100 && px[mid + 3] < 160, `about half see-through: ${px[mid + 3]}`);
  // it fades out step by step towards the edge, and the solid green is as it was
  assert.ok(px[at(375, 250) + 3] > px[at(395, 250) + 3] && px[at(395, 250) + 3] > px[at(412, 250) + 3]);
  assert.deepEqual([...px.subarray(at(300, 250), at(300, 250) + 4)], [...before.subarray(at(300, 250), at(300, 250) + 4)]);

  // and through the dots: the same cut-out prints no pink dot
  const made = await halftoneDesign(await sharp(before, { raw: { width: GW, height: GH, channels: 4 } }).png().toBuffer(), { teeIsDark: true });
  const { data } = await sharp(made.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let pinkDots = 0;
  for (let i = 0; i < data.length; i += 4) if (pinkish(data, i)) pinkDots++;
  assert.equal(pinkDots, 0);
});

test("what is not a fade is left alone: a flat colour with a pink rim, and a part that only looks like 'green + magenta'", () => {
  // an orange block with a hard 2 px pink rim (an orange is, in numbers, a yellow-green mixed with magenta too)
  const OW = 400;
  const orange = Buffer.alloc(OW * OW * 4);
  for (let y = 50; y < 350; y++) {
    for (let x = 50; x < 350; x++) {
      const rim = x < 52 || x >= 348 || y < 52 || y >= 348;
      orange.set(rim ? [250, 85, 172, 255] : [245, 170, 90, 255], (y * OW + x) * 4);
    }
  }
  const orangeBefore = Buffer.from(orange);
  unmixKeyFringe(orange, OW, OW);
  assert.ok(orange.equals(orangeBefore), "the orange block is untouched");

  // a flat dusty part (exactly green + 50% magenta) right beside the green of a real fade: a jump, not a fade
  const DUSTY = GREEN.map((v, k) => Math.round(v * 0.5 + KEY[k] * 0.5));
  const { px, GW, GH, at } = glowCutOut((x) => (x >= 100 && x < 250 ? DUSTY : null));
  const before = Buffer.from(px);
  assert.ok(unmixKeyFringe(px, GW, GH) > 5000, "the fade itself is still un-mixed");
  for (const [x, y] of [[110, 100], [175, 250], [240, 400], [249, 250]]) {
    assert.deepEqual([...px.subarray(at(x, y), at(x, y) + 4)], [...before.subarray(at(x, y), at(x, y) + 4)], `the dusty part at ${x},${y}`);
  }
});
