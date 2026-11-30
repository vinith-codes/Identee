// services/shopThemeService.js — the AI side of a collection's theme (1 Dec 2026)
//
// The AI (Gemini) looks at a sheet of the collection's tees and fills the theme's fixed slots (colours, font, pattern,
// card style, words, a banner idea); Google's picture maker draws the wide banner. Proven on the live Ayyappa and GTA
// tees on 30 Nov 2026 (the mock). The admin always sees the result before anything is published.
import fs from "fs/promises";
import sharp from "sharp";
import Product, { LIVE } from "../models/productModel.js";
import ReadyDesign from "../models/readyDesignModel.js";
import { collectionOf } from "../utils/shopRules.js";
import { localFilePath, uploadFile } from "../utils/imageStorage.js";
import { askJson, askJsonWithImage } from "./aiTextService.js";
import { generateImage } from "./aiImageService.js";
import { CARDS, EFFECTS, FONTS, PATTERNS } from "../utils/shopTheme.js";

const norm = (s) => String(s || "").trim().toLowerCase();

// the collection's tees, one per design (dark colours first, as the shop's cards): [{ slug, name, img, img2, style }]
export async function collectionTees(key) {
  const docs = (await Product.find(LIVE).select("brandname images readyDesign productdetails.color productdetails.garmentStyle createdAt").lean()).filter(
    (d) => collectionOf(d.brandname) === key && d.readyDesign,
  );
  const designs = await ReadyDesign.find({ _id: { $in: [...new Set(docs.map((d) => String(d.readyDesign)))] } })
    .select("slug")
    .lean();
  const slugOf = new Map(designs.map((r) => [String(r._id), r.slug]));
  const dark = (d) => (norm(d.productdetails?.color) === "white" ? 1 : 0);
  docs.sort((a, b) => dark(a) - dark(b) || b.createdAt - a.createdAt);
  const seen = new Set();
  const out = [];
  for (const d of docs) {
    // one per design name (the Men's / Women's / other colours of one design are one tee here)
    const name = String(d.brandname).split(" · ").slice(1).join(" · ").replace(/\s*[–-]\s*(men'?s|women'?s)\b.*$/i, "").trim() || d.brandname;
    const id = `${norm(name)}|${norm(d.productdetails?.garmentStyle)}`;
    const slug = slugOf.get(String(d.readyDesign));
    if (seen.has(id) || !slug || !d.images?.[0]) continue;
    seen.add(id);
    out.push({ slug, name, img: d.images[0], img2: d.images[1] || "", style: d.productdetails?.garmentStyle || "" });
  }
  return out;
}

// a stored picture's bytes (this server's uploads/ or a web address)
async function readPicture(url) {
  const file = localFilePath(url);
  if (file) return fs.readFile(file);
  if (/^https:\/\//.test(url)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
  }
  return null;
}

// one picture of up to 16 of the tees (4 across), for the AI to look at
export async function teeSheet(tees) {
  const W = 240;
  const H = 300;
  const tiles = [];
  for (const t of tees.slice(0, 16)) {
    try {
      const buf = await readPicture(t.img);
      if (buf) tiles.push(await sharp(buf).resize(W, H, { fit: "cover" }).jpeg({ quality: 80 }).toBuffer());
    } catch {
      /* a picture that can't be read is left out */
    }
  }
  if (!tiles.length) return null;
  const cols = Math.min(4, tiles.length);
  const rows = Math.ceil(tiles.length / cols);
  const data = await sharp({ create: { width: cols * W, height: rows * H, channels: 3, background: "#ffffff" } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * W, top: Math.floor(i / cols) * H })))
    .jpeg({ quality: 82 })
    .toBuffer();
  return { data, mime: "image/jpeg" };
}

// the AI may not make up facts about the tees (1 Dec 2026: its first real theme said "100% Breathable Cotton" and
// "pure black cotton" — nobody told it the fabric, and the collection has white tees too)
const factsRule = (tees = []) => {
  const styles = [...new Set(tees.map((t) => t.style).filter(Boolean))];
  return `- Facts: you do NOT know the fabric, material, weight, print method or quality, so NEVER mention them (no cotton, 100%, breathable, GSM, soft, premium fabric, pigments, ink, long-lasting, fade-free) and never say what colour the fabric is. Selling points (badges) may only use these true facts: every tee can be customized (add your name, words or a photo); each tee is printed one by one when you order${styles.length ? `; styles: ${styles.join(" and ")}` : ""}. Everything else: write about the designs, the devotion or mood, and the occasion. If the words now make such a claim, leave it out.`;
};

const RULES = `Rules:
- Words: short, plain English a buyer in India understands (unless asked for another language). Respectful wording for anything religious.
- Colours: hex. Text must be easy to read on its background (strong contrast), and the button colour must be readable with the background colour written on it. Use colours taken from the tees' own artwork and fabric.
- font: one of ${FONTS.join(", ")}. pattern: one of ${PATTERNS.join(", ")}. card: one of ${CARDS.join(", ")}. effect: one of ${EFFECTS.join(", ")} (lamps = small floating oil lamps, neon = a neon flicker on the heading).`;

const LOOK_JSON = `"palette": {"bg": "#", "surface": "#", "text": "#", "muted": "#", "accent": "#", "accent2": "#"},
 "font": "", "pattern": "", "card": "", "effect": ""`;
const WORDS_JSON = `"kicker": "2-4 words above the heading",
 "headline": "max 6 words",
 "tagline": "max 16 words",
 "badges": ["3 short selling points, max 4 words each, only from the true facts"],
 "button": "max 3 words",
 "filtersTitle": "max 3 words, what the filter bar is called",
 "footerLine": "max 12 words, a closing line at the end of the page",
 "makeTitle": "max 6 words: invite the buyer to customize a tee (add their name or photo)",
 "makeText": "max 20 words",
 "storyTitle": "max 6 words",
 "storyText": "2-3 short sentences about the collection",
 "seoTitle": "max 60 characters, for Google and WhatsApp shares",
 "seoDesc": "max 150 characters"`;
const BANNER_JSON = `"bannerPrompt": "a picture for the wide banner at the top: a SCENE or mood that fits the collection (not a copy of any tee artwork, no text, no letters, no logos, no real famous people), with calm darker space on the LEFT third for the heading. Written for an image AI, one paragraph."`;

const intro = (name, tees) =>
  `You design the look of ONE collection page ("${name}") in an Indian online t-shirt shop (IDENTEE). The picture shows the collection's tees; their names: ${tees
    .slice(0, 40)
    .map((t) => t.name)
    .join("; ")}.
The page layout stays the same (banner, words, tee cards, filters, cart); you only choose its look and words.`;

// words from the AI's answer → the theme's words (only what came back)
const wordsOf = (a = {}) => {
  const w = {};
  for (const k of ["kicker", "headline", "tagline", "button", "filtersTitle", "footerLine", "makeTitle", "makeText", "storyTitle", "storyText"]) if (typeof a[k] === "string") w[k] = a[k];
  if (Array.isArray(a.badges)) w.badges = a.badges.map(String);
  return w;
};
const lookOf = (a = {}) => ({ palette: a.palette, font: a.font, pattern: a.pattern, card: a.card, effect: a.effect });

/**
 * Ask the AI for (part of) a theme.
 * @param mode  all | three | words | colours | short | festive | ta | ml | hi | ask
 * @returns { patch, choices?, bannerPrompt?, seen?, calls } — patch: the parts of the theme to change
 */
export async function askTheme({ name, tees, mode, ask = "", current }) {
  const withPicture = ["all", "three", "colours", "ask", "banner"].includes(mode);
  const sheet = withPicture ? await teeSheet(tees) : null;
  if (withPicture && !sheet) throw Object.assign(new Error("This collection has no tee pictures to look at yet."), { status: 400 });
  let calls = 0;
  const once = (prompt, temperature) => {
    calls += 1;
    return sheet ? askJsonWithImage(prompt, sheet, temperature, undefined, { timeoutMs: 90_000 }) : askJson(prompt, temperature, undefined, { timeoutMs: 60_000 });
  };
  const call = once;

  if (mode === "banner") {
    const a = await call(`${intro(name, tees)}\nOnly the banner picture is changing. Words on the page: ${JSON.stringify({ headline: current.words.headline, tagline: current.words.tagline })}.\nAnswer JSON only:\n{${BANNER_JSON}}`, 0.8);
    return { patch: {}, bannerPrompt: a.bannerPrompt, calls };
  }

  if (mode === "all") {
    const a = await call(`${intro(name, tees)}\nMake a theme that matches what these tees are about, so a buyer feels it the moment the page opens.\n${RULES}\n${factsRule(tees)}\nAnswer JSON only:\n{"seen": "one sentence: what you see in these tees", ${LOOK_JSON},\n ${WORDS_JSON},\n ${BANNER_JSON}}`, 0.6);
    return { patch: { ...lookOf(a), words: wordsOf(a), seo: { title: a.seoTitle, desc: a.seoDesc } }, bannerPrompt: a.bannerPrompt, seen: a.seen, calls };
  }
  if (mode === "three") {
    const a = await call(`${intro(name, tees)}\nMake THREE clearly different themes for this collection (for example one calm, one bold, one festive), each matching the tees.\n${RULES}\n${factsRule(tees)}\nAnswer JSON only:\n{"themes": [{"label": "2-3 words naming the feel", ${LOOK_JSON},\n ${WORDS_JSON}}, … 3 in all]}`, 0.9);
    const choices = (Array.isArray(a.themes) ? a.themes : []).slice(0, 3).map((x) => ({ label: String(x.label || "").slice(0, 30), patch: { ...lookOf(x), words: wordsOf(x), seo: { title: x.seoTitle, desc: x.seoDesc } } }));
    if (!choices.length) throw Object.assign(new Error("The AI didn't send back any choices. Please try again."), { status: 502 });
    return { patch: {}, choices, calls };
  }
  if (mode === "colours") {
    const a = await call(`${intro(name, tees)}\nPick the page's colours (and font, pattern, card style, effect) again from the tees. The words stay as they are.\n${RULES}\n${factsRule(tees)}\nAnswer JSON only:\n{${LOOK_JSON}}`, 0.7);
    return { patch: lookOf(a), calls };
  }
  if (mode === "ask") {
    const a = await call(
      `${intro(name, tees)}\nThe shop owner wants this change: "${String(ask).slice(0, 400)}".\nThe theme now: ${JSON.stringify({ palette: current.palette, font: current.font, pattern: current.pattern, card: current.card, effect: current.effect, words: current.words })}\nChange what the owner asked for and keep the rest close to how it is.\n${RULES}\n${factsRule(tees)}\nAnswer JSON only, the WHOLE theme after the change:\n{${LOOK_JSON},\n ${WORDS_JSON},\n "newBanner": true/false (true only if the owner's ask needs a different banner picture), ${BANNER_JSON}}`,
      0.6,
    );
    return { patch: { ...lookOf(a), words: wordsOf(a) }, bannerPrompt: a.newBanner ? a.bannerPrompt : "", calls };
  }
  // words only: new ones, or the current ones rewritten
  const how = {
    words: "Write NEW words for the page (a fresh take, same collection).",
    short: "Rewrite the current words SHORTER: every line about half as long, same meaning.",
    festive: "Rewrite the current words to feel more FESTIVE and celebratory, same meaning.",
    ta: "Translate the current words into simple, natural Tamil (Tamil script). Keep the coupon-free meaning.",
    ml: "Translate the current words into simple, natural Malayalam (Malayalam script).",
    hi: "Translate the current words into simple, natural Hindi (Devanagari script).",
  }[mode];
  if (!how) throw Object.assign(new Error("Unknown AI job"), { status: 400 });
  const a = await call(
    `You write the words of ONE collection page ("${name}") in an Indian online t-shirt shop (IDENTEE). Tees: ${tees
      .slice(0, 40)
      .map((t) => t.name)
      .join("; ")}.\nThe words now: ${JSON.stringify(current.words)}\n${how}\nRespectful wording for anything religious.\n${factsRule(tees)}\nAnswer JSON only:\n{${WORDS_JSON}}`,
    0.6,
  );
  return { patch: { words: wordsOf(a), ...(mode === "words" ? { seo: { title: a.seoTitle, desc: a.seoDesc } } : {}) }, calls };
}

// Google draws the wide banner (no words in it); stored on this server → its address
export async function makeBanner(bannerPrompt) {
  const out = await generateImage({
    prompt: `${String(bannerPrompt).slice(0, 1500)} Wide cinematic banner, 16:9, no text, no letters, no logos, no watermark.`,
    ratio: "16:9",
    size: "2K",
  });
  const jpg = await sharp(out.buffer).resize(1920, 1080, { fit: "cover" }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return (await uploadFile(jpg, "image/jpeg", "shop-themes", "banner.jpg")).url;
}
