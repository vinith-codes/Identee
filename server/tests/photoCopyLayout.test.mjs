// "Copy the design" on a photo of a tee (4 Dec 2026): a whole side of a tee — a chest logo and a scene along the hem —
// is copied as one picture, cut into its parts, and each part is found on the customer's own photo, so the page can put
// each where it is on that tee (the chest logo had landed at the stomach). Through the real request; no AI is reached:
// the stand-in picture maker gives the drawing (AI_MOCK_PICTURE) and a saved answer stands in for the photo reading
// (AI_MOCK_MEASURE). The files the run stores are removed again.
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

const RED = [214, 30, 40];
const tmp = (name) => path.join(os.tmpdir(), `identee-photo-copy-${process.pid}-${name}`);
const drawing = tmp("drawing.png");
const answerFile = tmp("answer.json");

// the copy as the picture AI draws it: a small logo top right and a wide scene along the bottom, on the magenta key
async function writeDrawing() {
  const W = 800, H = 1200;
  const px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const logo = Math.hypot(x - 600, y - 220) < 70;
      const scene = x >= 60 && x < 740 && y >= 900 && y < 1120;
      px.set(logo || scene ? RED : [255, 0, 255], (y * W + x) * 3);
    }
  await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toFile(drawing);
}
// the customer's photo: a white tee on a dark table, the same logo on its chest and the scene along its hem
async function teePhoto() {
  const W = 600, H = 800;
  const px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const body = x >= 120 && x < 480 && y >= 80 && y < 740;
      const sleeves = y >= 80 && y < 260 && x >= 40 && x < 560;
      const neck = Math.hypot(x - 300, y - 80) < 55;
      const logo = Math.hypot(x - 390, y - 230) < 28;
      const scene = x >= 130 && x < 470 && y >= 600 && y < 720;
      px.set(logo || scene ? RED : neck ? [60, 45, 40] : body || sleeves ? [245, 245, 242] : [60, 45, 40], (y * W + x) * 3);
    }
  return sharp(px, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
}
// what the photo reading answers (boxes are [ymin, xmin, ymax, xmax], 0–1000 across the photo): part 1 = the logo
// (the copy's parts come top to bottom), part 2 = the scene
const FOUND = { found: true, collar: [40, 400, 170, 600], body: [100, 60, 925, 940], parts: [{ part: 1, box: [252, 603, 323, 697] }, { part: 2, box: [750, 217, 900, 783] }] };

const fakeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  return res;
};
const stored = [];
async function copy(body, answer = FOUND) {
  const env = { AI_IMAGE_PROVIDER: "mock", AI_MOCK_PICTURE: drawing, FILE_STORAGE: "local", AI_MOCK_MEASURE: answerFile, GEMINI_API_KEY: "test-key-not-used", IDENTEE_GEMINI_API_KEY: "" };
  const before = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  fs.writeFileSync(answerFile, JSON.stringify(answer));
  Setting.find = () => ({ select: () => ({ lean: async () => [{ key: "ai.dailyPerUser", value: 10 }, { key: "ai.imagesPerRequest", value: 1 }] }) });
  AiUsage.aggregate = async () => [];
  AiChatUsage.aggregate = async () => [];
  const rows = [];
  AiUsage.create = async (row) => rows.push(row);
  MyPicture.updateOne = async () => {};
  MyPicture.find = () => ({ sort: () => ({ skip: () => ({ select: () => ({ lean: async () => [] }) }) }) });
  MyPicture.findOne = () => ({ lean: async () => null });
  const realFetch = globalThis.fetch;
  const photo = await teePhoto();
  globalThis.fetch = async () => new Response(photo, { status: 200, headers: { "content-type": "image/jpeg" } }); // our own upload
  try {
    const res = fakeRes();
    let error = null;
    await makeAiDesign({ body: { copyUrl: "/uploads/designs/tee-photo.jpg", teeColour: "white", teeIsDark: false, ratio: 35 / 52, ...body }, user: { _id: "6ae0e519fd34553aecf59db3" }, protocol: "http", get: () => "localhost:5000" }, res, (e) => (error = e));
    for (const im of res.body?.images || []) stored.push(im.url, ...(im.parts || []).map((p) => p.url));
    return { status: res.statusCode, body: res.body, message: error?.message || "", rows };
  } finally {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(before)) {
      if (v == null) delete process.env[k];
      else process.env[k] = v;
    }
  }
}
const fileOf = (url) => path.join(UPLOADS_DIR, String(url).replace(/^\/uploads\//, ""));

test.before(writeDrawing);
test.after(() => {
  for (const f of [drawing, answerFile]) fs.rmSync(f, { force: true });
  for (const url of stored.filter(Boolean)) fs.rmSync(fileOf(url), { force: true });
});

test("a copied side of a tee comes back in its parts, each with its place on the tee in the customer's photo", async () => {
  const r = await copy({ layout: "front", layoutCm: 35, freePlaces: 8 });
  assert.equal(r.status, 201, r.message);
  const [im] = r.body.images;
  assert.match(im.url, /^\/uploads\/ai-designs\//, "the whole copy is still there");
  assert.equal(im.parts?.length, 2, "the logo and the scene");
  const [logo, scene] = im.parts;
  for (const p of im.parts) {
    assert.match(p.url, /^\/uploads\/ai-designs\//);
    assert.ok(fs.existsSync(fileOf(p.url)), "each part is a picture of its own");
    assert.ok(p.at && [p.at.d, p.at.r, p.at.w, p.at.h].every(Number.isFinite), `found on the photo: ${JSON.stringify(p.at)}`);
  }
  // the parts are cut to their own edges: the logo a small round thing, the scene wide
  assert.ok(Math.abs(logo.width / logo.height - 1) < 0.15 && scene.width / scene.height > 2.5);
  // where they are ON THE TEE: the logo high up and to the viewer's right, the scene low down and on the centre line
  assert.ok(logo.at.d < 0.35 && scene.at.d > 0.6, `the logo is on the chest, the scene near the hem: ${logo.at.d}, ${scene.at.d}`);
  assert.ok(logo.at.r > 0.1 && Math.abs(scene.at.r) < 0.1, `across: ${logo.at.r}, ${scene.at.r}`);
  assert.ok(scene.at.w > 2.5 * logo.at.w, "the scene is much wider than the logo, as on the tee");
});

test("without the page asking (a logo for the left chest, a poster) the copy goes on whole, as before", async () => {
  const r = await copy({});
  assert.equal(r.status, 201, r.message);
  assert.equal(r.body.images.length, 1);
  assert.equal(r.body.images[0].parts, undefined);
});

test("a photo that does not show that side of a tee: the copy goes on whole", async () => {
  const r = await copy({ layout: "front", layoutCm: 35, freePlaces: 8 }, { found: false });
  assert.equal(r.status, 201, r.message);
  assert.equal(r.body.images[0].parts, undefined);
  // …and so when the tee has no free place left
  const full = await copy({ layout: "front", layoutCm: 35, freePlaces: 0 });
  assert.equal(full.body.images[0].parts, undefined);
});

test("the photo reading finds the scene but not the small logo: the logo is placed from the copy's layout, on the chest — never on the scene", async () => {
  const r = await copy({ layout: "front", layoutCm: 35, freePlaces: 8 }, { ...FOUND, parts: [FOUND.parts[1]] });
  assert.equal(r.status, 201, r.message);
  const [logo, scene] = r.body.images[0].parts;
  assert.ok(scene.at && !scene.at.guessed && scene.at.d > 0.6, "the scene as measured");
  assert.equal(logo.at?.guessed, true, "the logo's place is worked out");
  assert.ok(logo.at.d < 0.4 && logo.at.d < scene.at.d - 0.3, `on the chest, well above the scene: ${logo.at.d}`);
  assert.ok(logo.at.w < scene.at.w / 2.5 && logo.at.h < scene.at.h, "and still a small logo");
  assert.ok(logo.at.r > 0.1, "to the viewer's right");
});
