// (14 Dec 2026) The review's medium findings, group "sa":
// - the day's pictures are held while they are made, so requests sent at the same time can't get past the limit;
// - the text helpers stop at Google's monthly cap and are counted;
// - deleting one upload removes only ITS small copies;
// - "Ask the IDENTEE team" keeps working for a big design;
// - the banner lettering's 16:9 retry runs;
// - a print job saves its print file only on the same picture; a re-sent ZIP's folder is kept; old upload parts go;
// - our own pictures are read from the disk (never from the request's Host), and "uploads/../" is not ours;
// - the AI figures and Help requests (customers' details) are for admins only.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import Setting from "../models/settingModel.js";
import AiUsage from "../models/aiUsageModel.js";
import AiChatUsage from "../models/aiChatUsageModel.js";
import { bannerRetry, fetchOurImage, isOurUpload, makeAiDesign, makeSlogans } from "../controllers/aiController.js";
import { makeDevelop } from "../controllers/assistantController.js";
import { keptDesign, DESIGN_MAX } from "../controllers/designHelpController.js";
import { isOurImage } from "../controllers/customizationController.js";
import { sweepParts, touchFolder } from "../controllers/printFileController.js";
import { UPLOADS_DIR, deleteStoredFile, isLocalUploadPath, smallCopyNames } from "../utils/imageStorage.js";
import { heldFor, holdPictures, STILL_MAKING, withPictureHolds } from "../utils/sa-pictureHolds.js";
import aiRoutes from "../routes/aiRoutes.js";
import { admin, adminOrSeller } from "../middleware/authMiddleware.js";

const saved = [];
const stub = (obj, name, fn) => {
  saved.push([obj, name, obj[name]]);
  obj[name] = fn;
};
const envBefore = { ...process.env };
afterEach(() => {
  while (saved.length) {
    const [obj, name, fn] = saved.pop();
    obj[name] = fn;
  }
  for (const k of Object.keys(process.env)) if (!(k in envBefore)) delete process.env[k];
  Object.assign(process.env, envBefore);
});

const USER = "6ae0e519fd34553aecf59db3";
const fakeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  return res;
};
// the $group sum of usedToday, read on example rows (as in dailyPictures.test.mjs)
const todayRows = (rows) => async (pipeline) => {
  const sum = pipeline.find((st) => st.$group)?.$group?.n?.$sum;
  if (!sum || !JSON.stringify(sum).includes("counted")) return [];
  return [{ _id: null, n: rows.length }];
};

/* ---------- B1 / C4: the day's pictures are held while they are made ---------- */
test("holdPictures: holds what is left, refuses past the limit, says when only the customer's own pictures in progress are in the way", async () => {
  const req = {};
  await withPictureHolds(async (r) => {
    const a = holdPictures(r, { user: "u-hold", used: 8, daily: 10, want: 4 });
    assert.deepEqual(a, { held: 2, left: 2, busy: false }); // only 2 left: 2 held
    assert.equal(heldFor("u-hold"), 2);
    const b = holdPictures(r, { user: "u-hold", used: 8, daily: 10 });
    assert.equal(b.held, 0);
    assert.equal(b.busy, true); // the 2 being made are the reason
    const c = holdPictures(r, { user: "u-hold2", used: 10, daily: 10 });
    assert.deepEqual(c, { held: 0, left: 0, busy: false }); // really used up
    const d = holdPictures(r, { user: "u-hold2", used: 7, daily: 10, want: 3, need: 4 });
    assert.equal(d.held, 0); // needs 4, has 3
  })(req, fakeRes(), () => {});
  assert.equal(heldFor("u-hold"), 0, "let go when the handler ended");
  // a handler that fails lets go too
  await withPictureHolds(async (r) => {
    holdPictures(r, { user: "u-hold3", used: 0, daily: 5, want: 3 });
    throw new Error("boom");
  })({}, fakeRes(), () => {}).catch(() => {});
  assert.equal(heldFor("u-hold3"), 0);
  assert.throws(() => holdPictures({}, { user: "x", used: 0, daily: 1 }), /not wrapped/);
});

// every request reaches the stand-in Google after a short wait and fails there (nothing is stored)
async function race(handler, bodies, used) {
  process.env.IDENTEE_GEMINI_API_KEY = "test-key-not-real";
  delete process.env.AI_IMAGE_PROVIDER;
  stub(Setting, "find", () => ({ select: () => ({ lean: async () => [{ key: "ai.dailyPerUser", value: 10 }, { key: "ai.imagesPerRequest", value: 1 }] }) }));
  stub(AiUsage, "aggregate", todayRows(Array.from({ length: used }, () => ({}))));
  stub(AiChatUsage, "aggregate", async () => []);
  const picture = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#ff00ff" } }).png().toBuffer();
  let drawn = 0;
  stub(globalThis, "fetch", async (url) => {
    if (!String(url).startsWith("https://generativelanguage.googleapis.com/")) return new Response(picture, { status: 200, headers: { "content-type": "image/png" } });
    drawn++;
    await new Promise((r) => setTimeout(r, 60));
    return new Response(JSON.stringify({ error: { message: "stand-in failure" } }), { status: 500, headers: { "content-type": "application/json" } });
  });
  const out = await Promise.all(
    bodies.map(async (body) => {
      const res = fakeRes();
      let error = null;
      await handler({ body, user: { _id: USER }, protocol: "http", get: () => "localhost:5000" }, res, (e) => (error = e));
      return { status: res.statusCode, message: error?.message || "" };
    }),
  );
  return { out, drawn };
}

test("6 new-design requests at once with 1 picture left: one is drawn, the others are refused", async () => {
  const { out, drawn } = await race(makeAiDesign, Array.from({ length: 6 }, () => ({ subject: "a lion", style: "Cartoon", ratio: 1 })), 9);
  assert.equal(drawn, 1, "only one picture asked of Google");
  const refused = out.filter((r) => r.status === 429);
  assert.equal(refused.length, 5);
  for (const r of refused) assert.equal(r.message, STILL_MAKING);
  assert.equal(heldFor(USER), 0, "all holds let go");
});

test("3 concept pieces at once with 1 picture left (Assistant): one is drawn", async () => {
  const body = { sheetUrl: "/uploads/ai-concepts/s.png", n: 1, pieces: ["front"], concept: { title: "Lion", front: "a lion with a crown" } };
  const { out, drawn } = await race(makeDevelop, [body, body, body], 9);
  assert.equal(drawn, 1);
  assert.equal(out.filter((r) => r.status === 429).length, 2);
  assert.equal(heldFor(USER), 0);
});

/* ---------- B2: text helpers stop at the monthly cap and are counted ---------- */
test("slogans: stop at Google's monthly cap (no call to Google); otherwise each answer is one counted line", async () => {
  process.env.IDENTEE_GEMINI_API_KEY = "test-key-not-real";
  stub(Setting, "find", () => ({ select: () => ({ lean: async () => [{ key: "ai.monthlyCapInr", value: 100 }] }) }));
  stub(AiChatUsage, "aggregate", async () => []);
  let google = 0;
  stub(globalThis, "fetch", async () => {
    google++;
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '["Roar loud","Born wild"]' }] } }] }), { status: 200, headers: { "content-type": "application/json" } });
  });
  const rows = [];
  stub(AiChatUsage, "create", async (row) => rows.push(row));
  const call = async () => {
    const res = fakeRes();
    let error = null;
    await makeSlogans({ body: { ask: "lions" } }, res, (e) => (error = e));
    return { status: res.statusCode, body: res.body, error };
  };
  stub(AiUsage, "aggregate", async () => [{ _id: false, cost: 150, images: 10, requests: 10 }]); // over the ₹100 cap
  const capped = await call();
  assert.equal(capped.status, 503);
  assert.equal(google, 0);
  assert.equal(rows.length, 0);
  stub(AiUsage, "aggregate", async () => [{ _id: false, cost: 10, images: 1, requests: 1 }]);
  const ok = await call();
  assert.equal(ok.status, 200, ok.error?.message);
  assert.deepEqual(ok.body.slogans, ["Roar loud", "Born wild"]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].model, "text:slogans");
  assert.equal(rows[0].costInr, 0.05); // a quarter of the default ₹0.2 message
});

test("routes: the free text helpers have a per-address and an all-visitors daily limit; AI figures and Help requests are admin-only", () => {
  const route = (p, method) => aiRoutes.stack.find((l) => l.route?.path === p && l.route.methods[method])?.route;
  for (const p of ["/slogans", "/improve", "/edit"]) assert.equal(route(p, "post").stack.length, 4, `${p}: minute + day + everyone + handler`);
  for (const [p, m] of [["/admin", "get"], ["/admin/requests", "get"], ["/help", "get"], ["/help/:id", "put"]]) {
    const fns = route(p, m).stack.map((l) => l.handle);
    assert.ok(fns.includes(admin), `${m} ${p} needs an admin`);
    assert.ok(!fns.includes(adminOrSeller), `${m} ${p} is not for sellers`);
  }
});

test("admin middleware: a seller who is not an admin is refused", () => {
  const res = fakeRes();
  assert.throws(() => admin({ user: { isSeller: true, isAdmin: false } }, res, () => {}), /Not authorized/);
  assert.equal(res.statusCode, 403);
  let passed = false;
  admin({ user: { isAdmin: true } }, fakeRes(), () => (passed = true));
  assert.ok(passed);
});

/* ---------- B3: only the deleted file's small copies go ---------- */
test("smallCopyNames: only this file's .w<width>.webp copies", () => {
  const names = ["a.png.w600.webp", "a.png.w240.webp", "a.png.w600.webp.123.tmp", "ab.png.w600.webp", "b.png.w600.webp", "a.png"];
  assert.deepEqual(smallCopyNames(names, "designs/a.png"), ["a.png.w600.webp", "a.png.w240.webp"]);
});

test("deleting one upload keeps the other pictures' small copies in its folder", async () => {
  const folder = "sa-medium-test";
  const dir = path.join(UPLOADS_DIR, folder);
  const sizes = path.join(UPLOADS_DIR, ".sizes", folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(sizes, { recursive: true });
  try {
    for (const f of ["one.png", "two.png"]) fs.writeFileSync(path.join(dir, f), "x");
    for (const f of ["one.png.w600.webp", "one.png.w240.webp", "two.png.w600.webp"]) fs.writeFileSync(path.join(sizes, f), "x");
    await deleteStoredFile(`/uploads/${folder}/one.png`);
    assert.ok(!fs.existsSync(path.join(dir, "one.png")));
    assert.deepEqual(fs.readdirSync(sizes), ["two.png.w600.webp"]);
    assert.ok(fs.existsSync(path.join(dir, "two.png")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(sizes, { recursive: true, force: true });
  }
});

/* ---------- B4: a big design no longer breaks "Ask the IDENTEE team" ---------- */
test("keptDesign: a small design whole; a big one without its pasted pictures; a giant one left out — never an error", () => {
  const small = { elements: [{ type: "text", text: "LION" }] };
  assert.deepEqual(keptDesign(small), small);
  const pasted = { elements: [{ type: "image", src: `data:image/png;base64,${"A".repeat(DESIGN_MAX)}` }, { type: "text", text: "LION" }] };
  const kept = keptDesign(pasted);
  assert.equal(kept.elements[0].src, "");
  assert.equal(kept.elements[1].text, "LION");
  const giant = { roster: Array.from({ length: 20000 }, (_, i) => ({ name: `Player number ${i}`, no: i })) };
  assert.equal(keptDesign(giant), null);
  assert.equal(keptDesign(null), null);
  assert.equal(keptDesign("text"), null);
});

/* ---------- B6: the banner's 16:9 retry ---------- */
test("bannerRetry: Google's 'shape not offered' (a 502 from generateImage) is retried at 16:9; a refusal is not", () => {
  assert.equal(bannerRetry({ status: 502 }), true);
  assert.equal(bannerRetry({ status: 400 }), true);
  assert.equal(bannerRetry({ status: 422 }), false); // refused: Grok's job, not a retry
  assert.equal(bannerRetry({ status: 502, noImage: true }), false); // a quiet refusal
});

/* ---------- B7: a print job saves only on the same picture ---------- */
test("print job: the print file is saved only when the picture at that place is still the same one", () => {
  const src = fs.readFileSync(new URL("../controllers/printFileController.js", import.meta.url), "utf8");
  assert.match(src, /if \(!fresh \|\| !target \|\| target\.src !== el\.src\) throw new Error\("The design changed while the picture was being prepared/);
});

/* ---------- B8: housekeeping of sent ZIPs and upload parts ---------- */
test("sweepParts: an upload part older than a day goes, a fresh one and other files stay", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sa-parts-"));
  try {
    for (const f of ["old.part", "new.part", "keep.txt"]) fs.writeFileSync(path.join(dir, f), "x");
    const old = new Date(Date.now() - 2 * 24 * 3600 * 1000);
    fs.utimesSync(path.join(dir, "old.part"), old, old);
    fs.utimesSync(path.join(dir, "keep.txt"), old, old);
    assert.equal(await sweepParts(dir), 1);
    assert.deepEqual(fs.readdirSync(dir).sort(), ["keep.txt", "new.part"]);
    assert.equal(await sweepParts(path.join(dir, "missing")), 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Send again touches the order's folder, so the 60-day sweep counts from the new send", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sa-zip-"));
  try {
    const old = new Date(Date.now() - 55 * 24 * 3600 * 1000);
    fs.utimesSync(dir, old, old);
    await touchFolder(dir);
    assert.ok(fs.statSync(dir).mtimeMs > Date.now() - 60_000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const src = fs.readFileSync(new URL("../controllers/printFileController.js", import.meta.url), "utf8");
  const resend = src.slice(src.indexOf("export const resendPrintZip"), src.indexOf("export const savePrintNote"));
  assert.match(resend, /await touchFolder\(path\.dirname\(p\)\);/);
});

/* ---------- B9 / C10: our own pictures ---------- */
test("'uploads/../' is not one of our pictures (AI requests and saved designs)", () => {
  for (const bad of ["/uploads/../api/x", "uploads/../x.png", "/uploads/a/../../b.png", "/uploads/.sizes/a.png", "/uploads//a.png", "https://evil.example/uploads/a.png"]) {
    assert.equal(isLocalUploadPath(bad), false, bad);
    assert.equal(isOurUpload(bad), false, bad);
    assert.equal(isOurImage(bad), false, bad);
  }
  for (const good of ["/uploads/designs/1765-ab12.png", "uploads/ai-designs/x.webp", "/uploads/banners/videos/v.mp4"]) {
    assert.equal(isOurUpload(good), true, good);
    assert.equal(isOurImage(good), true, good);
  }
});

test("fetchOurImage reads our picture from the disk and never asks the host the request named", async () => {
  const folder = "sa-medium-test-read";
  const dir = path.join(UPLOADS_DIR, folder);
  fs.mkdirSync(dir, { recursive: true });
  const urls = [];
  stub(globalThis, "fetch", async (url) => {
    urls.push(String(url));
    return new Response(Buffer.from("from-fetch"), { status: 200, headers: { "content-type": "image/png" } });
  });
  const evilReq = { protocol: "http", get: () => "attacker.example:8080" };
  try {
    fs.writeFileSync(path.join(dir, "pic.png"), "on-disk");
    const got = await fetchOurImage(`/uploads/${folder}/pic.png`, evilReq);
    assert.equal(got.data.toString(), "on-disk");
    assert.equal(got.mime, "image/png");
    const noSlash = await fetchOurImage(`uploads/${folder}/pic.png`, evilReq); // (no first slash: no broken address)
    assert.equal(noSlash.data.toString(), "on-disk");
    assert.equal(urls.length, 0, "nothing fetched for a picture on the disk");
    // "..": refused without any fetch
    await assert.rejects(fetchOurImage("/uploads/../api/users", evilReq), (e) => e.status === 404);
    await assert.rejects(fetchOurImage("http://attacker.example/uploads/a.png", evilReq), (e) => e.status === 404);
    assert.equal(urls.length, 0);
    // not on the disk: asked of this server's own inside address, never of the request's host
    await fetchOurImage(`/uploads/${folder}/missing.png`, evilReq);
    assert.equal(urls.length, 1);
    assert.match(urls[0], /^http:\/\/127\.0\.0\.1:\d+\/uploads\/sa-medium-test-read\/missing\.png$/);
    assert.ok(!urls.some((u) => u.includes("attacker")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
