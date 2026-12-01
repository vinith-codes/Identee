// The Halftone style through the real request (1 Dec 2026): a customer who types "halftone" gets a dotted design, its
// smooth copy is kept in My pictures, and a change starts from that smooth copy. No AI is reached: the stand-in
// picture maker (AI_IMAGE_PROVIDER=mock + AI_MOCK_PICTURE) gives back a smooth test drawing, and the files the run
// stores are removed again.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import Setting from "../models/settingModel.js";
import AiUsage from "../models/aiUsageModel.js";
import AiChatUsage from "../models/aiChatUsageModel.js";
import MyPicture from "../models/myPictureModel.js";
import { UPLOADS_DIR } from "../utils/imageStorage.js";
import { makeAiDesign } from "../controllers/aiController.js";

// the stand-in drawing: a gold disc that fades out towards its edge, on the magenta key background
const W = 640;
const drawing = path.join(os.tmpdir(), `identee-halftone-test-${process.pid}.png`);
async function writeDrawing() {
  const px = Buffer.alloc(W * W * 3);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const d = Math.hypot(x - W / 2, y - W / 2) / (W * 0.4);
      if (d >= 1) px.set([255, 0, 255], i);
      else {
        const k = d < 0.4 ? 1 : 1 - (d - 0.4) / 0.6; // solid middle, smooth fade to the edge
        px.set([Math.round(250 * k), Math.round(190 * k), Math.round(40 * k)], i);
      }
    }
  }
  await sharp(px, { raw: { width: W, height: W, channels: 3 } }).png().toFile(drawing);
}

const fakeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  return res;
};
const stored = [];
async function ask(body, { picture = null } = {}) {
  process.env.AI_IMAGE_PROVIDER = "mock";
  process.env.AI_MOCK_PICTURE = drawing;
  const oldStorage = process.env.FILE_STORAGE;
  process.env.FILE_STORAGE = "local";
  Setting.find = () => ({ select: () => ({ lean: async () => [{ key: "ai.dailyPerUser", value: 10 }, { key: "ai.imagesPerRequest", value: 1 }] }) });
  AiUsage.aggregate = async () => [];
  AiChatUsage.aggregate = async () => [];
  const rows = [];
  AiUsage.create = async (row) => rows.push(row);
  const listed = [];
  MyPicture.updateOne = async (q, u) => listed.push({ url: q.url, ...u.$set });
  MyPicture.find = () => ({ sort: () => ({ skip: () => ({ select: () => ({ lean: async () => [] }) }) }) });
  MyPicture.findOne = () => ({ lean: async () => picture });
  const realFetch = globalThis.fetch;
  const fetched = [];
  const smoothPicture = await sharp(drawing).png().toBuffer();
  globalThis.fetch = async (url) => {
    fetched.push(String(url));
    return new Response(smoothPicture, { status: 200, headers: { "content-type": "image/png" } }); // our own pictures
  };
  try {
    const res = fakeRes();
    let error = null;
    await makeAiDesign({ body, user: { _id: "6ae0e519fd34553aecf59db3" }, protocol: "http", get: () => "localhost:5000" }, res, (e) => (error = e));
    for (const p of listed) stored.push(p.url, p.source);
    return { status: res.statusCode, body: res.body, message: error?.message || "", rows, listed, fetched };
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.AI_IMAGE_PROVIDER;
    delete process.env.AI_MOCK_PICTURE;
    if (oldStorage == null) delete process.env.FILE_STORAGE;
    else process.env.FILE_STORAGE = oldStorage;
  }
}
const fileOf = (url) => path.join(UPLOADS_DIR, String(url).replace(/^\/uploads\//, ""));
async function look(url) {
  const { data, info } = await sharp(fileOf(url)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let soft = 0;
  let ink = 0;
  for (let p = 3; p < data.length; p += 4) {
    if (data[p] !== 0 && data[p] !== 255) soft++;
    if (data[p] === 255) ink++;
  }
  return { soft, ink, width: info.width, height: info.height };
}

test.before(writeDrawing);
test.after(() => {
  fs.rmSync(drawing, { force: true });
  for (const url of stored.filter(Boolean)) fs.rmSync(fileOf(url), { force: true });
});

test("'a tiger in halftone' (whatever style the page sent): a dotted design, listed as Halftone with its smooth copy", async () => {
  const r = await ask({ subject: "a tiger in halftone", style: "Cartoon", teeColour: "black", teeIsDark: true, ratio: 1 });
  assert.equal(r.status, 201, r.message);
  assert.equal(r.body.images.length, 1);
  assert.equal(r.rows[0].style, "Halftone");
  const [pic] = r.listed;
  assert.equal(pic.style, "Halftone");
  assert.match(pic.source, /^\/uploads\/ai-designs\//);
  assert.notEqual(pic.source, pic.url);
  const dotted = await look(pic.url);
  const smooth = await look(pic.source);
  assert.equal(dotted.soft, 0, "every pixel of the dotted design is solid or clear");
  assert.ok(smooth.soft > 0, "the smooth copy still has its soft cut edge");
  assert.ok(dotted.ink < smooth.ink, "the fade became dots: less ink than the smooth copy");
});

test("a plain request is untouched: no dots, no smooth copy", async () => {
  const r = await ask({ subject: "a tiger", style: "Cartoon", teeColour: "black", teeIsDark: true, ratio: 1 });
  assert.equal(r.status, 201, r.message);
  const [pic] = r.listed;
  assert.equal(pic.style, "Cartoon");
  assert.equal(pic.source, "");
});

test("changing a Halftone picture starts from its smooth copy and is dotted again; 'remove the halftone' takes the dots off", async () => {
  const picture = { url: "/uploads/ai-designs/1-dotted.png", style: "Halftone", source: "/uploads/ai-designs/1-smooth.png", about: "a tiger in halftone" };
  const r = await ask({ baseUrl: picture.url, change: "make it bigger", teeColour: "black", teeIsDark: true, ratio: 1 }, { picture });
  assert.equal(r.status, 201, r.message);
  assert.ok(r.fetched.some((u) => u.endsWith("/uploads/ai-designs/1-smooth.png")), "the smooth copy was the starting point");
  assert.ok(!r.fetched.some((u) => u.endsWith("/uploads/ai-designs/1-dotted.png")));
  assert.equal(r.listed[0].style, "Halftone");
  assert.equal((await look(r.listed[0].url)).soft, 0);

  const off = await ask({ baseUrl: picture.url, change: "remove the halftone", teeColour: "black", teeIsDark: true, ratio: 1 }, { picture });
  assert.equal(off.status, 201, off.message);
  assert.equal(off.listed[0].style, "");
  assert.equal(off.listed[0].source, "");
});

test("a photo redrawn in the Halftone style is dotted", async () => {
  const r = await ask({ photoUrl: "/uploads/designs/me.jpg", artStyle: "Halftone", teeColour: "white", teeIsDark: false, ratio: 1 });
  assert.equal(r.status, 201, r.message);
  assert.equal(r.listed[0].style, "Halftone");
  assert.equal((await look(r.listed[0].url)).soft, 0);
});

test("the customer's own words go with a photo: 'one colour cream halftone' prints one cream ink", async () => {
  const r = await ask({ photoUrl: "/uploads/designs/me.jpg", artStyle: "Halftone", asked: "turn my photo into a one colour cream halftone portrait", teeColour: "black", teeIsDark: true, ratio: 1 });
  assert.equal(r.status, 201, r.message);
  const { data } = await sharp(fileOf(r.listed[0].url)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const inks = new Set();
  for (let p = 0; p < data.length; p += 4) if (data[p + 3]) inks.add(`${data[p]},${data[p + 1]},${data[p + 2]}`);
  assert.deepEqual([...inks], ["242,233,210"]);
});
