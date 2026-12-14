// services/replicateService.js — the enlarger (Real-ESRGAN x4plus) run on Replicate's graphics cards (6 Nov 2026).
//
// Our server has no graphics card: this model takes hours per picture on its CPU (measured 6 Nov 2026), seconds on a
// GPU. Replicate charges per run (about ₹0.20–₹1 a picture). The same model made the files the print team approved.
//   REPLICATE_API_TOKEN   from replicate.com → API tokens (the admin pastes it into the server's .env)
//   REPLICATE_MOCK=1      laptop only: a plain smooth resize stands in, so the flow can be tried without paying
//
// Since 15 Nov 2026 the first choice is Topaz (topazlabs/image-upscale, same Replicate account, see enlargeWithTopaz
// below): Real-ESRGAN smooths a small picture as it enlarges it (the blurry prints), Topaz draws real detail and keeps
// faces. Real-ESRGAN stays as the admin's other choice and as the automatic backup when Topaz fails.
import sharp from "sharp";

const API = "https://api.replicate.com/v1";
const MODEL = "nightmareai/real-esrgan"; // Real-ESRGAN x4plus; face enhance stays OFF (it changes faces)
const token = () => process.env.REPLICATE_API_TOKEN?.trim() || "";
export const replicateMock = () => process.env.REPLICATE_MOCK?.trim() === "1";
export const replicateConfigured = () => replicateMock() || Boolean(token());
export const replicateModel = () => (replicateMock() ? "mock-resize" : "real-esrgan-x4plus");

// Replicate's graphics card takes at most 2,096,704 pixels (1448 × 1448) per picture (its error, 12 Nov 2026).
// A bigger picture is first made smaller to fit, a little under the limit; the model then draws it up to 4× and the
// caller resizes the result to the size it wants, so the print size is the same.
export const ENLARGER_MAX_PIXELS = 2_000_000;
/**
 * What to send to the enlarger for a W0×H0 picture that should end up `scale` times bigger.
 * @returns {{ w: number, h: number, scale: number, shrunk: boolean }}  the size sent, and the scale to ask for (≤ 4)
 */
export function fitForEnlarger(W0, H0, scale) {
  const f = Math.min(1, Math.sqrt(ENLARGER_MAX_PIXELS / (W0 * H0)));
  const w = Math.max(1, Math.floor(W0 * f)), h = Math.max(1, Math.floor(H0 * f));
  const want = (W0 * scale) / w; // how many times bigger the sent picture must become
  return { w, h, scale: Math.round(Math.min(4, Math.max(1, want)) * 100) / 100, shrunk: w < W0 || h < H0 };
}

const headers = () => ({ Authorization: `Bearer ${token()}`, "Content-Type": "application/json" });

// (14 Dec 2026) Time limits on every call to Replicate, the answer's body included. There were none: a call that
// stalled (or an answer that stopped half-way) kept the print job — and every job queued behind it, as they run one at
// a time — waiting until the connection gave up. API_MS: longer than a Topaz start's "Prefer: wait=60"; FILE_MS: a big
// picture going up or coming back.
const API_MS = 2 * 60 * 1000;
const FILE_MS = 5 * 60 * 1000;
const tooSlow = (err, what) => Object.assign(new Error(err?.name === "TimeoutError" || err?.name === "AbortError" ? `${what} did not answer in time.` : `${what} could not be reached (${err?.message || err}).`), { status: 504, cause: err });
// a picture Replicate made, fetched with a time limit (download and body)
async function fetchOutput(url, what) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(FILE_MS) });
    if (!r.ok) return { ok: false };
    return { ok: true, data: Buffer.from(await r.arrayBuffer()) };
  } catch (err) {
    throw tooSlow(err, what);
  }
}

// path: "/predictions" (under the API), or a whole Replicate address (a run's own urls.get, 15 Nov 2026)
async function api(path, init = {}) {
  let r, text;
  try {
    r = await fetch(/^https:\/\//.test(path) ? path : `${API}${path}`, { ...init, headers: { ...headers(), ...(init.headers || {}) }, signal: AbortSignal.timeout(API_MS) });
    text = await r.text();
  } catch (err) {
    throw tooSlow(err, "Replicate");
  }
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { detail: text };
  }
  if (!r.ok) {
    const err = new Error(body?.detail || body?.error || `Replicate answered ${r.status}`);
    err.status = r.status === 402 ? 402 : r.status === 401 ? 503 : r.status === 429 ? 429 : 502;
    if (r.status === 429) err.retryAfter = waitSeconds(r.headers.get("retry-after"), err.message);
    throw err;
  }
  return body;
}

// "Request was throttled … Your rate limit resets in ~5s." (Replicate allows 6 new runs a minute while the account has
// under $5 credit, 12 Nov 2026): how many seconds to wait before trying again
export function waitSeconds(retryAfterHeader, message = "") {
  const h = Number(retryAfterHeader);
  if (Number.isFinite(h) && h > 0) return Math.min(60, Math.ceil(h));
  const m = /resets in ~?\s*(\d+)\s*s/i.exec(String(message));
  return m ? Math.min(60, Number(m[1]) + 1) : 10;
}

// New runs are spaced at least CREATE_GAP_MS apart across the whole server (13 Nov 2026, "Prepare all" still hit
// "6 requests per minute": with under $5 credit Replicate allows one new run every 10 s, and two runs that came close
// together — a quick picture, two tabs, two admins — used up the retries). So the limit is never reached; the retries
// stay for anything else using the same account. Only the START of each request waits its turn: a Topaz run that
// holds its request open ("Prefer: wait", 15 Nov 2026) doesn't keep the next one waiting longer than the gap.
// (path / extra headers: Topaz runs go to its model's own address with "Prefer: wait", 15 Nov 2026)
export const CREATE_GAP_MS = 10500;
let createQueue = Promise.resolve(), lastCreate = 0;
export function createPrediction(body, log, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), opts = {}) {
  const turn = createQueue.then(async () => {
    const wait = lastCreate + CREATE_GAP_MS - Date.now();
    if (wait > 0) {
      log(`Waiting ${Math.ceil(wait / 1000)} s for the enlarger (Replicate takes one new run every 10 s on this account)…`);
      await sleep(wait);
    }
    lastCreate = Date.now();
  });
  createQueue = turn.catch(() => {});
  return turn.then(() => createWithRetries(body, log, sleep, opts));
}
// a new run, tried again while Replicate says "throttled" — for up to about 10 minutes (13 Nov 2026, user: "I should
// not see that error again"; 8 tries, about a minute, was not always enough when the account was busy elsewhere)
export const THROTTLE_TRIES = 60;
async function createWithRetries(body, log, sleep, { path = "/predictions", headers: extra = {} } = {}) {
  for (let tries = 1; ; tries++) {
    try {
      return await api(path, { method: "POST", body: JSON.stringify(body), headers: extra });
    } catch (err) {
      if (err.status !== 429 || tries >= THROTTLE_TRIES) {
        if (err.status === 429) err.message = `Replicate stayed busy for this account for about 10 minutes (too many runs a minute while its credit is under $5). Wait a few minutes and press Prepare again. (${err.message})`;
        throw err;
      }
      log(`Waiting for the enlarger (Replicate is busy): trying again in ${err.retryAfter} s…`);
      await sleep(err.retryAfter * 1000);
    }
  }
}

let versionId = null;
async function latestVersion() {
  if (versionId) return versionId;
  const m = await api(`/models/${MODEL}`);
  versionId = m?.latest_version?.id;
  if (!versionId) throw Object.assign(new Error("Replicate did not say which version of the enlarger to use."), { status: 502 });
  return versionId;
}

/**
 * Enlarge a picture. The RGB goes through the model exactly as the laptop tool did it (no see-through handed over:
 * the caller resizes the design's own shape smoothly, as the approved files were made).
 * @param {Buffer} rgbPng   a PNG with no alpha
 * @param {number} scale    how many times bigger (1–4; the model draws 4x and Replicate resizes to this)
 * @param {(t:string)=>void} [log]
 * @returns {Promise<Buffer>}  PNG
 */
export async function enlargeWithReplicate(rgbPng, scale, log = () => {}) {
  // too big for the graphics card: made smaller first (the result may then be smaller than asked: the caller resizes it)
  const m0 = await sharp(rgbPng, { limitInputPixels: false }).metadata();
  const fit = fitForEnlarger(m0.width, m0.height, scale);
  let png = rgbPng;
  if (fit.shrunk) {
    log(`Too big for the graphics card (${m0.width}×${m0.height}): sent as ${fit.w}×${fit.h}, enlarged ${fit.scale}×`);
    png = await sharp(rgbPng, { limitInputPixels: false }).resize(fit.w, fit.h, { kernel: "lanczos3" }).png({ compressionLevel: 3 }).toBuffer();
  }
  if (replicateMock()) {
    log("mock enlarger (plain resize) — laptop only");
    return sharp(png, { limitInputPixels: false }).resize(Math.round(fit.w * fit.scale), Math.round(fit.h * fit.scale), { kernel: "lanczos3" }).png({ compressionLevel: 3 }).toBuffer();
  }
  if (!token()) throw Object.assign(new Error("The enlarger (Replicate) is not set up on this server: REPLICATE_API_TOKEN is missing."), { status: 503 });
  const version = await latestVersion();
  const input = { image: `data:image/png;base64,${png.toString("base64")}`, scale: fit.scale, face_enhance: false };
  let p = await createPrediction({ version, input }, log);
  const started = Date.now();
  while (p.status === "starting" || p.status === "processing") {
    if (Date.now() - started > 10 * 60 * 1000) throw Object.assign(new Error("The enlarger took more than 10 minutes."), { status: 504 });
    await new Promise((r) => setTimeout(r, 2500));
    p = await api(`/predictions/${p.id}`);
    log(`enlarger: ${p.status}`);
  }
  if (p.status !== "succeeded") throw Object.assign(new Error(`The enlarger failed: ${p.error || p.status}`), { status: 502 });
  const url = Array.isArray(p.output) ? p.output[0] : p.output;
  const r = await fetchOutput(url, "The enlarged picture");
  if (!r.ok) throw Object.assign(new Error("The enlarged picture could not be fetched from Replicate."), { status: 502 });
  return sharp(r.data, { limitInputPixels: false }).png({ compressionLevel: 3 }).toBuffer();
}

/* ---------- Topaz (15 Nov 2026) ---------- */
// Topaz has no 1,448 px limit: fitForEnlarger is NOT used for it (in the 15 Nov 2026 test that shrink threw a 4K
// picture's detail away). It takes a file address, so the picture first goes to Replicate's own file store.
const TOPAZ_MODEL = "topazlabs/image-upscale";
export const topazModel = () => (replicateMock() ? "mock-resize" : "topaz-image-upscale");
export const TOPAZ_TIMEOUT_MS = 5 * 60 * 1000; // longer than this: the caller uses Real-ESRGAN instead

// Topaz only enlarges 2×, 4× or 6×: the next one up from what is asked; the caller resizes the result to the exact size
export const topazFactor = (scale) => (scale <= 2.5 ? "2x" : scale <= 4 ? "4x" : "6x");

/**
 * Topaz's settings for one picture (proved on real pictures, 15 Nov 2026):
 *   a photo: "Low Resolution V2" when it is small (under about 2 MP), else "Standard V2"; faces sharpened at 0.8 with
 *   creativity 0 (the same face, only clearer)
 *   drawn, painted or AI-made art: "CGI", faces left alone
 * @param {{ scale: number, kind: "photo"|"art", width: number, height: number, image: string }} o  image: the file's address
 */
export function topazInput({ scale, kind, width, height, image }) {
  const upscale_factor = topazFactor(scale);
  if (kind === "photo") {
    return { image, enhance_model: width * height < 2_000_000 ? "Low Resolution V2" : "Standard V2", upscale_factor, output_format: "png", face_enhancement: true, face_enhancement_strength: 0.8, face_enhancement_creativity: 0 };
  }
  return { image, enhance_model: "CGI", upscale_factor, output_format: "png", face_enhancement: false };
}

// Topaz is billed in units of $0.05, by the size of the picture it gives back (up to 24 MP 1 unit, 48 MP 2, 60 MP 3,
// 96 MP 4, 132 MP 5, 168 MP 6). The finished run says how many; when it doesn't, they are worked out from that size.
const UNIT_STEPS = [[24, 1], [48, 2], [60, 3], [96, 4], [132, 5], [168, 6]];
export function topazUnits(prediction, outWidth, outHeight) {
  const said = Number(prediction?.metrics?.unspecified_billing_metric);
  if (Number.isFinite(said) && said > 0) return said;
  const mp = (outWidth * outHeight) / 1e6;
  const step = UNIT_STEPS.find(([max]) => mp <= max);
  return step ? step[1] : Math.ceil(mp / 28);
}

// the picture into Replicate's file store (multipart, field "content") -> { id, urls: { get } }
async function uploadToReplicate(png) {
  const form = new FormData();
  form.append("content", new Blob([png], { type: "image/png" }), "picture.png");
  let r, body;
  try {
    r = await fetch(`${API}/files`, { method: "POST", headers: { Authorization: `Bearer ${token()}` }, body: form, signal: AbortSignal.timeout(FILE_MS) });
    body = await r.json().catch((err) => {
      if (err?.name === "TimeoutError" || err?.name === "AbortError") throw err;
      return {};
    });
  } catch (err) {
    throw tooSlow(err, "Replicate's file store");
  }
  if (!r.ok || !body?.urls?.get) throw Object.assign(new Error(body?.detail || `Replicate's file store answered ${r.status}`), { status: r.status === 402 ? 402 : 502 });
  return body;
}

/**
 * Enlarge a picture with Topaz. Same input as enlargeWithReplicate (an RGB PNG, no see-through), never made smaller
 * first. Throws on any problem (refused, failed, longer than timeoutMs): the caller then uses Real-ESRGAN.
 * @param {Buffer} rgbPng
 * @param {number} scale   how many times bigger the caller wants it (Topaz is asked for 2×, 4× or 6×; the caller resizes)
 * @param {{ kind?: "photo"|"art", log?: (t:string)=>void, timeoutMs?: number, sleep?: (ms:number)=>Promise<void>, pollMs?: number }} [o]
 * @returns {Promise<{ png: Buffer, units: number }>}  units: what Replicate bills (0 for the laptop's stand-in)
 */
export async function enlargeWithTopaz(rgbPng, scale, { kind = "art", log = () => {}, timeoutMs = TOPAZ_TIMEOUT_MS, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pollMs = 2500 } = {}) {
  const m0 = await sharp(rgbPng, { limitInputPixels: false }).metadata();
  const factor = topazFactor(scale);
  if (replicateMock()) {
    log(`mock Topaz (plain resize ${factor}) — laptop only`);
    const n = parseInt(factor, 10);
    return { png: await sharp(rgbPng, { limitInputPixels: false }).resize(m0.width * n, m0.height * n, { kernel: "lanczos3" }).png({ compressionLevel: 3 }).toBuffer(), units: 0 };
  }
  if (!token()) throw Object.assign(new Error("Topaz (Replicate) is not set up on this server: REPLICATE_API_TOKEN is missing."), { status: 503 });
  const started = Date.now();
  const file = await uploadToReplicate(rgbPng);
  try {
    const input = topazInput({ scale, kind, width: m0.width, height: m0.height, image: file.urls.get });
    log(`Topaz: ${input.enhance_model}, ${factor}${input.face_enhancement ? ", faces kept" : ""}…`);
    let p = await createPrediction({ input }, log, sleep, { path: `/models/${TOPAZ_MODEL}/predictions`, headers: { Prefer: "wait=60" } });
    while (p.status === "starting" || p.status === "processing") {
      if (Date.now() - started > timeoutMs) {
        // (14 Dec 2026) the cancel is waited for now (it has a time limit), and the run's id goes with the error: the
        // caller logs it, so if Replicate finished or billed the run anyway it can be found on Replicate's bill — the
        // cost of a run over time used to leave no trace at all
        if (p.urls?.cancel) await api(p.urls.cancel, { method: "POST" }).catch(() => {}); // (not billed for what it didn't make)
        throw Object.assign(new Error(`Topaz took more than ${Math.round(timeoutMs / 60000)} minutes.`), { status: 504, topazRun: p.id || null });
      }
      await sleep(pollMs);
      p = await api(p.urls?.get || `/predictions/${p.id}`);
      log(`Topaz: ${p.status}`);
    }
    if (p.status !== "succeeded") throw Object.assign(new Error(`Topaz failed: ${p.error || p.status}`), { status: 502 });
    const url = Array.isArray(p.output) ? p.output[0] : p.output;
    if (!url) throw Object.assign(new Error("Topaz finished without a picture."), { status: 502 });
    const r = await fetchOutput(url, "Topaz's picture");
    if (!r.ok) throw Object.assign(new Error("Topaz's picture could not be fetched from Replicate."), { status: 502 });
    const out = r.data;
    const m1 = await sharp(out, { limitInputPixels: false }).metadata();
    return { png: out, units: topazUnits(p, m1.width, m1.height) };
  } finally {
    // the customer's picture is not left in Replicate's file store
    if (file.id) fetch(`${API}/files/${encodeURIComponent(file.id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token()}` } }).catch(() => {});
  }
}
