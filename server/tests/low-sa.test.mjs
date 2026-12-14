// (14 Dec 2026) The review's low findings, group "sa":
// - AI settings: every value is checked before anything is saved;
// - the team's own AI work (print, Studio, …) no longer uses up the admin's daily pictures;
// - pictures already paid for are counted even when a later step fails;
// - Google's / Replicate's answers are read inside the time limit;
// - a ".." ZIP name is refused; a Topaz run over time leaves its run id in the log;
// - a picture that says it has billions of pixels is refused, and its small copy is not tried again and again.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import sharp from "sharp";
import Setting from "../models/settingModel.js";
import AiUsage from "../models/aiUsageModel.js";
import AiChatUsage from "../models/aiChatUsageModel.js";
import { makeAiDesign, saveAiAdmin, usedToday, TEAM_KINDS } from "../controllers/aiController.js";
import { enlargeForPrint, safeName } from "../controllers/printFileController.js";
import { askJson, readBody } from "../services/aiTextService.js";
import { enlargeWithTopaz } from "../services/replicateService.js";
import { isRealPicture } from "../utils/realPicture.js";
import { copyFailed, sizedCopy, MAX_COPY_PIXELS } from "../utils/uploadsServer.js";
import { UPLOADS_DIR } from "../utils/imageStorage.js";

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
const settingsWith = (rows = []) => () => ({ select: () => ({ lean: async () => rows }) });

/* ---------- G3: AI settings save is all or nothing ---------- */
test("saveAiAdmin: a wrong value further down the list saves nothing (the monthly cap above it is left alone)", async () => {
  stub(Setting, "find", settingsWith());
  const writes = [];
  stub(Setting, "findOneAndUpdate", async (q, u) => writes.push([q.key, u.$set.value]));
  const res = fakeRes();
  let error = null;
  await saveAiAdmin({ body: { monthlyCapInr: 500, dailyPerUser: 10, imagesPerRequest: 999 }, user: { _id: USER } }, res, (e) => (error = e));
  assert.equal(res.statusCode, 400);
  assert.match(error?.message || "", /enter a number/);
  assert.deepEqual(writes, [], "nothing was saved");
  // all good: every key is saved
  error = null;
  await saveAiAdmin({ body: { monthlyCapInr: 500, dailyPerUser: 10, printEnlarger: "topaz" }, user: { _id: USER } }, fakeRes(), (e) => (error = e));
  assert.equal(error, null);
  assert.deepEqual(writes.map(([k]) => k).sort(), ["ai.dailyPerUser", "ai.monthlyCapInr", "ai.printEnlarger"]);
});

/* ---------- B10: the team's own AI work is not the admin's day ---------- */
test("usedToday leaves out the team's own work (print copies, Topaz runs, Studio, Collection maker, themes, places)", async () => {
  let match = null;
  stub(AiUsage, "aggregate", async (p) => ((match = p.find((s) => s.$match)?.$match), [{ n: 2 }]));
  assert.equal(await usedToday(USER), 2);
  assert.deepEqual(match.kind, { $nin: TEAM_KINDS });
  for (const k of ["print", "studio", "collection", "theme", "placement"]) assert.ok(TEAM_KINDS.includes(k), k);
  for (const k of ["new", "change", "photo", "fix", "copy", "inspired", "sheet", "develop", "match", "worn"]) assert.ok(!TEAM_KINDS.includes(k), `${k} is a customer's picture`);
});

/* ---------- B4: a paid picture is counted even when a later step fails ---------- */
test("makeAiDesign: when the step after the AI fails, the paid picture's usage row is still written", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "low-sa-"));
  const broken = path.join(dir, "broken.png");
  fs.writeFileSync(broken, Buffer.from("not a picture at all")); // what the stand-in AI "draws": the next step can't read it
  Object.assign(process.env, { AI_IMAGE_PROVIDER: "mock", AI_MOCK_PICTURE: broken, FILE_STORAGE: "local" });
  stub(Setting, "find", settingsWith([{ key: "ai.dailyPerUser", value: 10 }]));
  stub(AiUsage, "aggregate", async () => []);
  stub(AiChatUsage, "aggregate", async () => []);
  const rows = [];
  stub(AiUsage, "create", async (row) => rows.push(row));
  const photo = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#3366cc" } }).jpeg().toBuffer();
  stub(globalThis, "fetch", async () => new Response(photo, { status: 200, headers: { "content-type": "image/jpeg" } })); // our own upload
  try {
    const res = fakeRes();
    let error = null;
    await makeAiDesign({ body: { fixUrl: "/uploads/designs/low-sa-not-there.jpg", fixKind: "photo", teeColour: "white", ratio: 1 }, user: { _id: USER } }, res, (e) => (error = e));
    assert.ok(error, "the request still fails");
    assert.equal(rows.length, 1, "but the picture made is counted");
    assert.equal(rows[0].kind, "fix");
    assert.equal(rows[0].images, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ---------- B2: the answer is read inside the time limit ---------- */
// an answer whose headers come at once and whose body never ends (until the request is cut off)
const stalledAnswer = (init) =>
  new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode('{"candidates":'));
        init?.signal?.addEventListener("abort", () => c.error(new DOMException("This operation was aborted", "AbortError")));
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
test("askJson: an answer that stalls half-way ends at the time limit (it used to wait for the connection to give up)", async () => {
  process.env.IDENTEE_GEMINI_API_KEY = "test-key-not-real";
  stub(globalThis, "fetch", async (url, init) => stalledAnswer(init));
  const started = Date.now();
  await assert.rejects(askJson("hello", 0.3, "test-model", { timeoutMs: 80 }), (err) => err.status === 502);
  assert.ok(Date.now() - started < 3000);
});
test("readBody: an unreadable answer is null as before; one cut off by the time limit throws", async () => {
  const ctrl = new AbortController();
  assert.equal(await readBody(new Response("not json"), ctrl), null);
  ctrl.abort();
  await assert.rejects(readBody({ json: async () => Promise.reject(new DOMException("aborted", "AbortError")) }, ctrl));
});

/* ---------- B7: the ZIP's name ---------- */
test("safeName: a name of only dots is not a file name", () => {
  assert.equal(safeName(".."), "print-files.zip");
  assert.equal(safeName("."), "print-files.zip");
  assert.equal(safeName(" . . "), "print-files.zip");
  assert.equal(safeName("../../etc"), "....etc"); // (slashes are taken out: it stays inside the order folder)
  assert.equal(safeName("VF-2026-0029.zip"), "VF-2026-0029.zip");
  assert.equal(safeName(""), "print-files.zip");
});

/* ---------- B8: a Topaz run over its time limit leaves its id ---------- */
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
test("enlargeWithTopaz: a run over its time limit is cancelled (waited for) and its id goes with the error", async () => {
  process.env.REPLICATE_API_TOKEN = "test-token-not-real";
  delete process.env.REPLICATE_MOCK;
  let cancelled = false;
  stub(globalThis, "fetch", async (url, init = {}) => {
    if (String(url).endsWith("/files") && init.method === "POST") return json({ id: "f9", urls: { get: "https://api.replicate.com/v1/files/f9" } }, 201);
    if (String(url).endsWith("/predictions") && init.method === "POST") return json({ id: "p9", status: "processing", urls: { get: "https://api.replicate.com/v1/predictions/p9", cancel: "https://api.replicate.com/v1/predictions/p9/cancel" } }, 201);
    if (String(url).endsWith("/cancel")) {
      await new Promise((r) => setTimeout(r, 20));
      cancelled = true;
      return json({});
    }
    return new Response(null, { status: 204 });
  });
  const input = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#ffffff" } }).png().toBuffer();
  await assert.rejects(enlargeWithTopaz(input, 2, { sleep: async () => {}, timeoutMs: 0 }), (err) => err.status === 504 && err.topazRun === "p9");
  assert.ok(cancelled, "the cancel was waited for");
});
test("enlargeForPrint: the timed-out Topaz run's id is in the job's log, then the backup enlarges it", async () => {
  const lines = [];
  const rgbPng = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#ffffff" } }).png().toBuffer();
  const errs = [];
  stub(console, "error", (...a) => errs.push(a.join(" ")));
  const made = await enlargeForPrint({
    rgbPng,
    keep: 2,
    useTopaz: true,
    kindOf: () => "art",
    log: (t) => lines.push(t),
    topaz: async () => Promise.reject(Object.assign(new Error("Topaz took more than 5 minutes."), { status: 504, topazRun: "p9" })),
    esrgan: async () => rgbPng,
  });
  assert.equal(made.enlarger, "real-esrgan-backup");
  assert.ok(lines.some((l) => l.includes("p9")), lines.join("\n"));
  assert.ok(errs.some((l) => l.includes("p9")));
});

/* ---------- C14: a picture that says it has billions of pixels ---------- */
// a real 1×1 PNG whose header is changed to say 60,000 × 60,000
async function bombPng() {
  const png = Buffer.from(await sharp({ create: { width: 1, height: 1, channels: 3, background: "#000000" } }).png().toBuffer());
  png.writeUInt32BE(60000, 16);
  png.writeUInt32BE(60000, 20);
  png.writeUInt32BE(zlib.crc32(png.subarray(12, 29)) >>> 0, 29); // the header's own check number
  return png;
}
// (the upload check already refused it: sharp's metadata() keeps its own pixel limit — kept here as a guard)
test("isRealPicture refuses an upload that says it is bigger than sharp's limit; real pictures still pass", async () => {
  const bomb = await bombPng();
  const meta = await sharp(bomb, { limitInputPixels: false }).metadata();
  assert.equal(meta.width * meta.height > MAX_COPY_PIXELS, true, "the header really says 3.6 billion pixels");
  assert.equal(await isRealPicture(bomb), false);
  assert.equal(await isRealPicture(await sharp({ create: { width: 4000, height: 5000, channels: 3, background: "#123456" } }).jpeg().toBuffer()), true);
});
test("sizedCopy: the small copy of such a picture fails at once and is not tried again", async () => {
  const rel = `low-sa-test/bomb-${process.pid}.png`;
  const file = path.join(UPLOADS_DIR, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await bombPng());
  try {
    const started = Date.now();
    await assert.rejects(sizedCopy(rel, 240), /pixel/i);
    assert.ok(Date.now() - started < 5000, "refused from the header, not decoded");
    assert.ok(copyFailed(path.join(UPLOADS_DIR, ".sizes", `${rel}.w240.webp`)));
    await assert.rejects(sizedCopy(rel, 240), /could not be made before/);
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
    fs.rmSync(path.join(UPLOADS_DIR, ".sizes", "low-sa-test"), { recursive: true, force: true });
  }
});
