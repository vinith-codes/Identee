// controllers/shopThemeController.js — Shop your IDENTEE collection themes (1 Dec 2026)
//
// Admin → Shop your IDENTEE → Collection themes: the admin makes each collection's look (with the AI or by hand),
// checks it, and publishes it now or on dates. The shop reads the published ones from GET /api/shop/themes.
// The theme's shape and checks: utils/shopTheme.js; the AI: services/shopThemeService.js.
import asyncHandler from "express-async-handler";
import crypto from "crypto";
import ShopTheme from "../models/shopThemeModel.js";
import Setting from "../models/settingModel.js";
import AiUsage from "../models/aiUsageModel.js";
import Product, { LIVE } from "../models/productModel.js";
import { collectionOf, collectionTitle } from "../utils/shopRules.js";
import { readCollections } from "../utils/shopCollections.js";
import { cleanTheme, isShowing, publicTheme, themeChecks, todayIST, FONTS, PATTERNS, CARDS, EFFECTS } from "../utils/shopTheme.js";
import { askTheme, collectionTees, makeBanner } from "../services/shopThemeService.js";
import { readSettings } from "./aiController.js";
import { aiImageConfigured } from "../services/aiImageService.js";
import { aiTextConfigured } from "../services/aiTextService.js";
import { siteAddress } from "../utils/siteAddress.js";
import { publicBase } from "./printFileController.js";

const TEMPLATES_KEY = "shop.themeTemplates";
const MAX_VERSIONS = 20;
const slugKey = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9-]+/g, "").slice(0, 40);
const stamp = () => new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// the shop's collections: key → { name, count (designs), photo }
async function shopCollections() {
  const docs = await Product.find(LIVE).select("brandname images").lean();
  const conf = await readCollections();
  const map = new Map();
  for (const d of docs) {
    const key = collectionOf(d.brandname);
    if (!key) continue;
    if (!map.has(key)) map.set(key, { key, name: conf?.items?.[key]?.name || collectionTitle(d.brandname), designs: new Set(), photo: d.images?.[0] || "" });
    map.get(key).designs.add(String(d.brandname).split(" · ").slice(1).join(" · ").replace(/\s*[–-]\s*(men'?s|women'?s)\b.*$/i, "").toLowerCase());
  }
  const at = (k) => (conf?.order?.indexOf(k) ?? -1) < 0 ? 1e6 : conf.order.indexOf(k);
  return [...map.values()].map((c) => ({ key: c.key, name: c.name, count: c.designs.size, photo: c.photo })).sort((a, b) => at(a.key) - at(b.key) || a.name.localeCompare(b.name));
}

const findCollection = async (req, res) => {
  const key = slugKey(req.params.key);
  const c = (await shopCollections()).find((x) => x.key === key);
  if (!c) {
    res.status(404);
    throw new Error("This collection isn't in the shop.");
  }
  return c;
};

const refuse = (res, status, message) => {
  res.status(status);
  throw new Error(message);
};

// a short "what changed" list for the versions
const pushVersion = (doc, what, theme) => {
  doc.versions = [{ at: stamp(), what, theme }, ...(doc.versions || [])].slice(0, MAX_VERSIONS);
};

// the public list is read by every shop page: kept for a minute, cleared when something is published
let cache = null;
const clearCache = () => {
  cache = null;
};

// --- the shop (public) ---

// the spotlight tee's name and pictures, for its box on the collection page (none if it left the shop)
async function withSpot(key, theme) {
  if (!theme.spot || !theme.on.spotlight) return { ...theme, spotTee: null };
  const t = (await collectionTees(key)).find((x) => x.slug === theme.spot);
  return { ...theme, spotTee: t ? { slug: t.slug, name: t.name, img: t.img, img2: t.img2 } : null };
}

// GET /api/shop/themes  → { themes: { ayyappa: theme, … } } — the published themes showing today
export const getShopThemes = asyncHandler(async (req, res) => {
  if (!cache || cache.until < Date.now() || cache.day !== todayIST()) {
    const docs = await ShopTheme.find({ live: { $ne: null } }).select("key live schedule").lean();
    const themes = {};
    for (const d of docs) if (isShowing(d)) themes[d.key] = await withSpot(d.key, publicTheme(cleanTheme(d.live)));
    cache = { themes, until: Date.now() + 60_000, day: todayIST() };
  }
  res.set("Cache-Control", "public, max-age=60");
  res.json({ themes: cache.themes });
});

// GET /api/shop/themes/preview/:token  → { key, theme } — the private preview link shows the admin's draft
export const getThemePreview = asyncHandler(async (req, res) => {
  const token = String(req.params.token || "").replace(/[^a-f0-9]/g, "");
  const doc = token.length >= 16 ? await ShopTheme.findOne({ previewToken: token }).select("key draft live").lean() : null;
  if (!doc) refuse(res, 404, "This preview link has expired.");
  res.set("Cache-Control", "no-store");
  res.json({ key: doc.key, theme: await withSpot(doc.key, publicTheme(cleanTheme(doc.draft || doc.live))) });
});

// GET /api/shop/themes/share/:key — the link to share a collection on WhatsApp / Google: the theme's share title,
// text and banner as preview tags, then on to the collection's page
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export function collectionSharePage({ title, desc, image, to }) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="IDENTEE">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${image ? `<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1920">
<meta property="og:image:height" content="1080">
<meta name="twitter:card" content="summary_large_image">
` : ""}<meta property="og:url" content="${esc(to)}">
<link rel="canonical" href="${esc(to)}">
<meta http-equiv="refresh" content="0; url=${esc(to)}">
</head><body style="font:16px Arial,sans-serif;text-align:center;padding:40px 16px">
<p><a href="${esc(to)}">${esc(title)} →</a></p>
<script>location.replace(${JSON.stringify(to.split("<").join("%3C"))})</script>
</body></html>`;
}
export const shareCollection = asyncHandler(async (req, res) => {
  const key = slugKey(req.params.key);
  const shop = await siteAddress();
  const to = `${shop}/ready-made/${key}`;
  const doc = key ? await ShopTheme.findOne({ key }).select("live schedule").lean() : null;
  const name = (await readCollections())?.items?.[key]?.name || key.toUpperCase();
  const t = isShowing(doc) ? cleanTheme(doc.live, { name }) : null;
  const banner = t ? publicTheme(t).banner.url : "";
  const image = banner ? (/^https:/.test(banner) ? banner : `${publicBase(req)}${banner}`) : "";
  res.set("Cache-Control", "public, max-age=300");
  res.type("html").send(
    collectionSharePage({
      title: t?.seo.title || `${name} tees · IDENTEE`,
      desc: t?.seo.desc || "Ready-to-wear tees you can customize, with free shipping. IDENTEE.",
      image,
      to,
    }),
  );
});

// --- the admin ---

// GET /api/studio/shop/themes  → { collections: [{ key, name, count, photo, state, schedule }] }
export const listThemes = asyncHandler(async (req, res) => {
  const list = await shopCollections();
  const docs = await ShopTheme.find({ key: { $in: list.map((c) => c.key) } }).select("key live draft schedule").lean();
  const byKey = new Map(docs.map((d) => [d.key, d]));
  res.json({
    collections: list.map((c) => {
      const d = byKey.get(c.key);
      const state = !d ? "none" : d.live ? (isShowing(d) ? "live" : "scheduled") : d.draft ? "draft" : "none";
      return { ...c, state, schedule: d?.live ? d.schedule : null, colours: (d?.live || d?.draft)?.palette || null };
    }),
  });
});

async function editorPayload(c, doc) {
  const tees = await collectionTees(c.key);
  const settings = await readSettings();
  const made = new Set(doc?.madeFromTees || []);
  const tpl = await Setting.findOne({ key: TEMPLATES_KEY }).lean();
  return {
    key: c.key,
    name: c.name,
    draft: cleanTheme(doc?.draft || doc?.live || {}, { name: c.name }),
    hasDraft: Boolean(doc?.draft),
    live: doc?.live ? cleanTheme(doc.live, { name: c.name }) : null,
    showing: isShowing(doc),
    schedule: doc?.schedule?.mode ? { mode: doc.schedule.mode, from: doc.schedule.from || "", to: doc.schedule.to || "" } : { mode: "now", from: "", to: "" },
    versions: (doc?.versions || []).map((v) => ({ at: v.at, what: v.what })),
    previewToken: doc?.previewToken || "",
    aiLook: doc?.aiLook || null,
    madeAt: doc?.madeAt || null,
    // tees added since the AI last looked (only once it has looked)
    newTees: made.size ? tees.filter((t) => !made.has(t.slug)).length : 0,
    tees,
    templates: Array.isArray(tpl?.value) ? tpl.value : [],
    lists: { fonts: FONTS, patterns: PATTERNS, cards: CARDS, effects: EFFECTS },
    ai: {
      text: aiTextConfigured(),
      picture: aiImageConfigured(),
      // what a job costs, for the buttons (₹): a text answer, and one wide banner (a 2K picture)
      textInr: settings.chatPricePerMessageInr,
      bannerInr: Math.round(settings.pricePerImageInr * 1.5 * 100) / 100,
    },
  };
}

// GET /api/studio/shop/themes/:key  → everything the Theme Studio needs for one collection
export const getTheme = asyncHandler(async (req, res) => {
  const c = await findCollection(req, res);
  res.json(await editorPayload(c, await ShopTheme.findOne({ key: c.key }).lean()));
});

// PUT /api/studio/shop/themes/:key  { theme }  → { draft } — save the draft (customers don't see it)
export const saveThemeDraft = asyncHandler(async (req, res) => {
  const c = await findCollection(req, res);
  const draft = cleanTheme(req.body?.theme, { name: c.name });
  await ShopTheme.findOneAndUpdate({ key: c.key }, { $set: { draft, updatedBy: req.user._id } }, { upsert: true });
  res.json({ draft });
});

// POST /api/studio/shop/themes/:key/publish  { theme, schedule: { mode, from, to } }
export const publishTheme = asyncHandler(async (req, res) => {
  const c = await findCollection(req, res);
  const theme = cleanTheme(req.body?.theme, { name: c.name });
  const bad = themeChecks(theme).filter((x) => x.hard && !x.ok);
  if (bad.length) refuse(res, 400, "The words or the button would be hard to read with these colours. Fix the colours first.");
  const s = req.body?.schedule || {};
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
  const schedule = s.mode === "dates" ? { mode: "dates", from: day(s.from), to: day(s.to) } : { mode: "now", from: "", to: "" };
  if (schedule.mode === "dates" && (!schedule.from || !schedule.to || schedule.from > schedule.to)) refuse(res, 400, "Pick a start date and an end date (the end on or after the start).");
  const doc = (await ShopTheme.findOne({ key: c.key })) || new ShopTheme({ key: c.key });
  doc.draft = theme;
  doc.live = theme;
  doc.schedule = schedule;
  pushVersion(doc, schedule.mode === "dates" ? `Published for ${schedule.from} → ${schedule.to}` : "Published", theme);
  doc.updatedBy = req.user._id;
  await doc.save();
  clearCache();
  res.json(await editorPayload(c, doc.toObject()));
});

// POST /api/studio/shop/themes/:key/plain  → customers see the plain look again (the theme is kept)
export const plainLook = asyncHandler(async (req, res) => {
  const c = await findCollection(req, res);
  const doc = await ShopTheme.findOne({ key: c.key });
  if (doc?.live) {
    if (!doc.draft) doc.draft = doc.live;
    doc.live = null;
    pushVersion(doc, "Back to the plain look", doc.draft);
    doc.updatedBy = req.user._id;
    await doc.save();
    clearCache();
  }
  res.json(await editorPayload(c, doc?.toObject() || null));
});

// POST /api/studio/shop/themes/:key/restore  { index }  → that version becomes the draft (publish to show it)
export const restoreThemeVersion = asyncHandler(async (req, res) => {
  const c = await findCollection(req, res);
  const doc = await ShopTheme.findOne({ key: c.key });
  const v = doc?.versions?.[Number(req.body?.index)];
  if (!v?.theme) refuse(res, 404, "That version isn't there any more.");
  doc.draft = cleanTheme(v.theme, { name: c.name });
  doc.updatedBy = req.user._id;
  await doc.save();
  res.json(await editorPayload(c, doc.toObject()));
});

// POST /api/studio/shop/themes/:key/copy  { to, theme }  → the theme becomes the other collection's draft
export const copyTheme = asyncHandler(async (req, res) => {
  const c = await findCollection(req, res);
  const to = (await shopCollections()).find((x) => x.key === slugKey(req.body?.to));
  if (!to || to.key === c.key) refuse(res, 400, "Pick another collection to copy to.");
  const theme = cleanTheme(req.body?.theme, { name: c.name });
  // the tees are that collection's own: no spotlight or pinned tees from this one
  const draft = cleanTheme({ ...theme, spot: "", pinned: [], seo: { title: "", desc: "" } }, { name: to.name });
  await ShopTheme.findOneAndUpdate({ key: to.key }, { $set: { draft, updatedBy: req.user._id } }, { upsert: true });
  res.json({ ok: true, to: to.name });
});

// POST /api/studio/shop/themes/:key/preview-link  → { previewToken } — a private link that shows the draft
export const makePreviewLink = asyncHandler(async (req, res) => {
  const c = await findCollection(req, res);
  const doc = (await ShopTheme.findOne({ key: c.key })) || new ShopTheme({ key: c.key });
  if (req.body?.theme) doc.draft = cleanTheme(req.body.theme, { name: c.name });
  if (!doc.previewToken || req.body?.renew) doc.previewToken = crypto.randomBytes(12).toString("hex");
  await doc.save();
  res.json({ previewToken: doc.previewToken });
});

// POST /api/studio/shop/themes/:key/keep  → the new tees are noted as seen: the "refresh the theme?" notice goes away
export const keepTheme = asyncHandler(async (req, res) => {
  const c = await findCollection(req, res);
  const doc = await ShopTheme.findOne({ key: c.key });
  if (doc?.madeFromTees?.length) {
    doc.madeFromTees = (await collectionTees(c.key)).map((t) => t.slug);
    await doc.save();
  }
  res.json({ newTees: 0 });
});

// POST /api/studio/shop/themes/:key/banner  (a picture file, "image")  → { url } — the admin's own banner
export const uploadThemeBanner = asyncHandler(async (req, res) => {
  await findCollection(req, res);
  if (!req.file?.path) refuse(res, 400, "Choose a picture for the banner.");
  res.json({ url: req.file.path });
});

// POST /api/studio/shop/themes/:key/ai  { mode, ask, theme, banner }
//   mode: all | three | words | banner | colours | short | festive | ta | ml | hi | ask
//   → { theme (the draft after the AI, saved), choices? (mode three: 3 themes to pick from, nothing saved), cost }
export const aiTheme = asyncHandler(async (req, res) => {
  const c = await findCollection(req, res);
  const mode = String(req.body?.mode || "");
  if (!["all", "three", "words", "banner", "colours", "short", "festive", "ta", "ml", "hi", "ask"].includes(mode)) refuse(res, 400, "Unknown AI job.");
  if (mode === "ask" && !String(req.body?.ask || "").trim()) refuse(res, 400, "Write what you want changed.");
  if (!aiTextConfigured()) refuse(res, 503, "The AI is not set up on this server.");
  const settings = await readSettings();
  const current = cleanTheme(req.body?.theme, { name: c.name });
  const tees = await collectionTees(c.key);
  if (!tees.length) refuse(res, 400, "This collection has no tees in the shop yet.");

  let result;
  try {
    result = await askTheme({ name: c.name, tees, mode, ask: req.body?.ask, current });
  } catch (err) {
    console.error("[themes] AI failed:", err.message);
    refuse(res, err.status === 400 ? 400 : 502, err.status === 400 ? err.message : "The AI couldn't make the theme just now. Please try again in a minute.");
  }
  // a new banner: with a whole new theme (unless the admin said no), on its own, or when the ask needs one
  const wantBanner = result.bannerPrompt && (mode === "banner" || mode === "ask" || (mode === "all" && req.body?.banner !== false));
  let bannerUrl = "";
  if (wantBanner) {
    if (!aiImageConfigured()) refuse(res, 503, "The picture maker is not set up on this server.");
    try {
      bannerUrl = await makeBanner(result.bannerPrompt);
    } catch (err) {
      console.error("[themes] banner failed:", err.message);
      refuse(res, 502, "The banner picture couldn't be made just now. Please try again in a minute.");
    }
  }
  const cost = Math.round((result.calls * settings.chatPricePerMessageInr + (bannerUrl ? settings.pricePerImageInr * 1.5 : 0)) * 100) / 100;
  await AiUsage.create({
    user: req.user._id,
    kind: "theme",
    prompt: `Collection theme — ${c.name}: ${mode}${req.body?.ask ? ` (${String(req.body.ask).slice(0, 300)})` : ""}`,
    images: bannerUrl ? 1 : 0,
    costInr: cost,
    model: bannerUrl ? "theme + banner" : "theme",
  });

  if (mode === "three") return res.json({ choices: result.choices.map((x) => ({ label: x.label, theme: cleanTheme(merge(current, x.patch), { name: c.name }) })), cost });

  const next = merge(current, result.patch);
  if (bannerUrl) next.banner = { ...next.banner, aiUrl: bannerUrl, src: "ai" };
  const theme = cleanTheme(next, { name: c.name });
  const doc = (await ShopTheme.findOne({ key: c.key })) || new ShopTheme({ key: c.key });
  doc.draft = theme;
  if (mode === "all") {
    doc.madeFromTees = tees.map((t) => t.slug);
    doc.madeAt = new Date();
    doc.aiLook = { palette: theme.palette, font: theme.font, pattern: theme.pattern, card: theme.card, effect: theme.effect };
  }
  doc.updatedBy = req.user._id;
  await doc.save();
  res.json({ theme, cost, seen: result.seen || "", newTees: 0 });
});

// the AI's partial answer over the current theme (words and seo merged field by field; empty answers ignored)
function merge(current, patch = {}) {
  const out = { ...current };
  for (const k of ["palette", "font", "pattern", "card", "effect"]) if (patch[k]) out[k] = k === "palette" ? { ...current.palette, ...patch.palette } : patch[k];
  if (patch.words) {
    out.words = { ...current.words };
    for (const [k, v] of Object.entries(patch.words)) if ((Array.isArray(v) && v.length) || (typeof v === "string" && v.trim())) out.words[k] = v;
  }
  if (patch.seo) out.seo = { title: patch.seo.title || current.seo.title, desc: patch.seo.desc || current.seo.desc };
  return out;
}

// GET /api/studio/shop/theme-templates → { templates }  ·  POST { name, look } adds one  ·  DELETE /:i removes one
// (a "ready-made look" the admin saved: colours, font, pattern, card style, effect — shown on every collection's Start tab)
const readTemplates = async () => {
  const doc = await Setting.findOne({ key: TEMPLATES_KEY }).lean();
  return Array.isArray(doc?.value) ? doc.value : [];
};
const writeTemplates = (list, userId) =>
  Setting.findOneAndUpdate(
    { key: TEMPLATES_KEY },
    { $set: { value: list, type: "json", category: "shop", isPublic: false, description: "Collection themes: the admin's saved ready-made looks", updatedBy: userId } },
    { upsert: true },
  );
export const saveThemeTemplate = asyncHandler(async (req, res) => {
  const name = String(req.body?.name || "").replace(/\s+/g, " ").trim().slice(0, 30);
  if (!name) refuse(res, 400, "Give the look a name.");
  const t = cleanTheme(req.body?.look || {});
  const look = { name, palette: t.palette, font: t.font, pattern: t.pattern, card: t.card, effect: t.effect };
  const list = [look, ...(await readTemplates()).filter((x) => x.name !== name)].slice(0, 30);
  await writeTemplates(list, req.user._id);
  res.json({ templates: list });
});
export const deleteThemeTemplate = asyncHandler(async (req, res) => {
  const list = await readTemplates();
  // (14 Dec 2026) a wrong number (not a whole number, below 0, past the end) used to delete the FIRST saved look:
  // splice(NaN, 1) removes item 0
  const i = Number(req.params.i);
  if (!Number.isInteger(i) || i < 0 || i >= list.length) refuse(res, 404, "That saved look isn't there any more.");
  list.splice(i, 1);
  await writeTemplates(list, req.user._id);
  res.json({ templates: list });
});
