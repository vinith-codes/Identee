// Review fixes, group fa (14 Dec 2026): the picture cache (konvaRender loadImage) and a faded print-ready picture in the
// .ai (vectorPrint drawPicture). Konva, the site's address helper and the font files can't load in Node, so they are
// swapped for stand-ins here; the code under test is the real one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const hooks = `
export async function resolve(spec, ctx, next) {
  if (spec === "konva") return { url: "data:text/javascript,export default {}", shortCircuit: true };
  if (spec.endsWith("?url")) return { url: "data:text/javascript,export default ''", shortCircuit: true };
  if (/utils\\/imageUrl(\\.js)?$/.test(spec)) return { url: "data:text/javascript,export const imageUrl = (u, w) => (w ? u + '?w=' + w : u)", shortCircuit: true };
  return next(spec, ctx);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);

// a browser picture: loads, or fails, a moment after its address is set (fail: addresses with "bad" in them)
const made = [];
let badNow = true;
globalThis.Image = class {
  set src(v) {
    this._src = v;
    made.push(v);
    setTimeout(() => {
      if (v.includes("bad") && badNow) this.onerror?.();
      else {
        this.complete = true;
        this.naturalWidth = 10;
        this.onload?.();
      }
    }, 1);
  }
  get src() {
    return this._src;
  }
};

const { loadImage, cachedImage } = await import("../src/studio/konvaRender.js");

test("E1: a picture that failed once is asked again next time (not failed for the whole visit)", async () => {
  badNow = true;
  await assert.rejects(loadImage("/uploads/bad.png"));
  const before = made.length;
  badNow = false; // the connection is back
  const img = await loadImage("/uploads/bad.png");
  assert.equal(made.length, before + 1, "a new request was made");
  assert.equal(img.naturalWidth, 10);
  assert.ok(cachedImage("/uploads/bad.png"), "and it is kept once it has loaded");
});

test("a picture that loaded is still kept and reused", async () => {
  const a = await loadImage("/uploads/good.png");
  const before = made.length;
  const b = await loadImage("/uploads/good.png");
  assert.equal(a, b);
  assert.equal(made.length, before);
});

test("E4: a full-size original asked with keep: false is not kept", async () => {
  const img = await loadImage("/uploads/photo.jpg", { full: true, keep: false });
  assert.equal(img.naturalWidth, 10);
  assert.equal(cachedImage("/uploads/photo.jpg", true), null);
  // the print files' full-size pictures are kept as before
  await loadImage("/uploads/print.jpg", { full: true });
  assert.ok(cachedImage("/uploads/print.jpg", true));
  // keep: false reuses one already kept
  const before = made.length;
  await loadImage("/uploads/print.jpg", { full: true, keep: false });
  assert.equal(made.length, before);
});

test("E3: a faded print-ready picture is faded in the .ai; a solid one gets no fade", async () => {
  const { PDFDocument, PDFName } = await import("pdf-lib");
  const zlib = await import("node:zlib");
  const { drawPicture, pictureAlpha } = await import("../src/studio/vectorPrint.js");
  assert.equal(pictureAlpha(undefined), 1);
  assert.equal(pictureAlpha(1), 1);
  assert.equal(pictureAlpha(0.4), 0.4);
  assert.equal(pictureAlpha(0), 0.05); // as the canvas draws it (buildNodes)

  const make = async (opacity) => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([100, 100]);
    // a 2 × 2 picture: each row a filter byte + 3 × 2 colour bytes
    const flate = new Uint8Array(zlib.deflateSync(Buffer.from([0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 3, 4, 5, 6])));
    const pic = { width: 2, height: 2, clip: "M 0 0 L 2 0 L 2 2 L 0 2 Z", flate };
    drawPicture(pdf, page, pic, { m: [1, 0, 0, 1, 10, 10], nw: 50, nh: 50 }, 100, "DeviceRGB", opacity);
    const states = page.node.normalizedEntries().Resources.get(PDFName.of("ExtGState"));
    return states ? states.entries() : [];
  };
  const faded = await make(0.4);
  assert.equal(faded.length, 1, "a graphics state is added");
  assert.equal(String(faded[0][1].get(PDFName.of("ca"))), "0.4");
  assert.equal(String(faded[0][1].get(PDFName.of("CA"))), "0.4");
  const solid = await make(undefined);
  assert.equal(solid.length, 0, "a solid picture is drawn as before");
});
