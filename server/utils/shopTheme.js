// utils/shopTheme.js — a Shop your IDENTEE collection's theme (1 Dec 2026, the owner: "these are enough build it")
//
// Admin → Shop your IDENTEE → Collection themes: each collection gets its own look (colours, font, banner, words,
// sections, offer, pinned tees …) that the AI can make from the collection's tees and the admin can change by hand —
// no developer needed. The website only draws what is listed here, so every value is checked against these lists.
//
// A theme ("look") is plain data:
//   palette { bg, surface, text, muted, accent, accent2 }  font  hs  pattern  card  radius  hoverBack  effect
//   banner { src: ai|upload|plain, aiUrl, uploadUrl, layout, height, dark, focus, motion }
//   words { kicker, headline, tagline, button, badges[], filtersTitle, footerLine, makeTitle, makeText, storyTitle, storyText }
//   faq [{ q, a }]  order [section…]  on { section: bool }  offer { text, code, ends }
//   spot (a tee's slug)  pinned [slug…]  sort  where { page, home, tee }  seo { title, desc }

export const FONTS = ["Cinzel", "Yatra One", "Playfair Display", "Marcellus", "Bebas Neue", "Anton", "Monoton", "Righteous", "Bungee", "Archivo Black", "Poppins"];
export const PATTERNS = ["none", "temple-arch", "kolam-dots", "sun-rays", "neon-grid", "stars", "palm-lines", "halftone"];
export const CARDS = ["soft", "glow", "framed-gold", "neon-outline", "plain"];
export const EFFECTS = ["none", "sparkles", "lamps", "neon"];
export const SECTIONS = ["offer", "hero", "badges", "spotlight", "filters", "grid", "make", "story", "reviews", "faq", "foot"];
export const SORTS = ["featured", "newest", "popular", "price_asc"];
const SRC = ["ai", "upload", "plain"];
const LAYOUTS = ["left", "centre"];
const HEIGHTS = ["short", "medium", "tall"];
const FOCUS = ["left", "center", "right"];
const MOTION = ["none", "zoom"];
const PALETTE_KEYS = ["bg", "surface", "text", "muted", "accent", "accent2"];

// the plain look (what Shop your IDENTEE looks like without a theme): used to fill anything missing
export const PLAIN_PALETTE = { bg: "#ffffff", surface: "#fbf7ee", text: "#15130f", muted: "#71695b", accent: "#15130f", accent2: "#7a5b12" };
export const DEFAULT_ORDER = SECTIONS;
export const DEFAULT_ON = { offer: false, hero: true, badges: true, spotlight: false, filters: true, grid: true, make: true, story: false, reviews: false, faq: false, foot: true };

const line = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const para = (v, max) => String(v ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const num = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const hex = (v, fallback) => {
  const s = String(v || "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return fallback;
};
// a picture address this site serves (/uploads/… or https://…), nothing else (no javascript:, no data:)
export const safeUrl = (v) => {
  const s = String(v || "").trim();
  return /^\/uploads\/[\w./-]+$/.test(s) || /^https:\/\/[\w.-]+\/[\w./%?=&:-]*$/.test(s) ? s.slice(0, 500) : "";
};
const slug = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9-]+/g, "").slice(0, 80);
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");

// a clean, complete theme from whatever was sent (the admin's screen, the AI, an old version)
export function cleanTheme(raw = {}, { name = "" } = {}) {
  const t = raw && typeof raw === "object" ? raw : {};
  const p = t.palette || {};
  const b = t.banner || {};
  const w = t.words || {};
  const order = [...new Set((Array.isArray(t.order) ? t.order : []).filter((s) => SECTIONS.includes(s)))];
  for (const s of SECTIONS) if (!order.includes(s)) order.push(s); // a section never goes missing, it can only be off
  const on = {};
  for (const s of SECTIONS) on[s] = t.on && typeof t.on[s] === "boolean" ? t.on[s] : DEFAULT_ON[s];
  on.grid = true; // the tees always show
  const badges = (Array.isArray(w.badges) ? w.badges : String(w.badges || "").split("|")).map((x) => line(x, 40)).filter(Boolean).slice(0, 4);
  return {
    palette: Object.fromEntries(PALETTE_KEYS.map((k) => [k, hex(p[k], PLAIN_PALETTE[k])])),
    font: pick(t.font, FONTS, "Poppins"),
    hs: num(t.hs, 0.8, 1.3, 1),
    pattern: pick(t.pattern, PATTERNS, "none"),
    card: pick(t.card, CARDS, "soft"),
    radius: Math.round(num(t.radius, 0, 24, 16)),
    hoverBack: t.hoverBack !== false,
    effect: pick(t.effect, EFFECTS, "none"),
    banner: {
      src: pick(b.src, SRC, b.aiUrl || b.uploadUrl ? "ai" : "plain"),
      aiUrl: safeUrl(b.aiUrl),
      uploadUrl: safeUrl(b.uploadUrl),
      layout: pick(b.layout, LAYOUTS, "left"),
      height: pick(b.height, HEIGHTS, "medium"),
      dark: num(b.dark, 0, 1, 0.6),
      focus: pick(b.focus, FOCUS, "right"),
      motion: pick(b.motion, MOTION, "none"),
    },
    words: {
      kicker: line(w.kicker, 40),
      headline: line(w.headline, 60) || line(name, 60),
      tagline: line(w.tagline, 180),
      button: line(w.button, 24) || "Shop now",
      badges,
      filtersTitle: line(w.filtersTitle, 30),
      footerLine: line(w.footerLine, 120),
      makeTitle: line(w.makeTitle, 60) || "Make it yours",
      makeText: para(w.makeText, 240) || "Every tee can be customized: change the words, add your name or a photo.",
      storyTitle: line(w.storyTitle, 60),
      storyText: para(w.storyText, 600),
    },
    faq: (Array.isArray(t.faq) ? t.faq : [])
      .map((f) => ({ q: line(f?.q, 120), a: para(f?.a, 500) }))
      .filter((f) => f.q && f.a)
      .slice(0, 6),
    order,
    on,
    offer: { text: line(t.offer?.text, 80), code: line(t.offer?.code, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, ""), ends: day(t.offer?.ends) },
    spot: slug(t.spot),
    pinned: [...new Set((Array.isArray(t.pinned) ? t.pinned : []).map(slug).filter(Boolean))].slice(0, 12),
    sort: pick(t.sort, SORTS, "featured"),
    where: { page: t.where?.page !== false, home: Boolean(t.where?.home ?? true), tee: Boolean(t.where?.tee) },
    seo: { title: line(t.seo?.title, 70), desc: line(t.seo?.desc, 200) },
  };
}

// the banner picture the theme shows now ("" = plain colour)
export const bannerOf = (t) => (t.banner.src === "plain" ? "" : t.banner.src === "upload" ? t.banner.uploadUrl || t.banner.aiUrl : t.banner.aiUrl || t.banner.uploadUrl);

// today in India, "2026-12-01"
export const todayIST = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);

// is a published theme showing today? (publish now = yes; on dates = from ≤ today ≤ until)
export function isShowing(doc, now = new Date()) {
  if (!doc?.live) return false;
  const s = doc.schedule || {};
  if (s.mode !== "dates") return true;
  const today = todayIST(now);
  return (!s.from || s.from <= today) && (!s.to || today <= s.to);
}

// --- the page check (the admin's screen shows the same list; Publish refuses unreadable colours) ---
const lum = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [16, 8, 0]
    .map((s) => ((n >> s) & 255) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
};
export const contrast = (a, b) => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
// [{ ok, key, hard }] — hard = Publish waits until it is fixed
// words that claim fabric or quality facts (the AI is told not to; a person may type a true one) — a reminder only
const CLAIMS = /\b(cotton|polyester|fabric|material|breathable|gsm|pigments?|fade[- ]?(free|proof|resistant)|long[- ]lasting)\b|\b100\s?%/i;
const textsOf = (t) => [...Object.values(t.words).flat(), t.seo.title, t.seo.desc, t.offer.text, ...t.faq.flatMap((f) => [f.q, f.a])].map(String);
const claimIn = (t) => textsOf(t).find((x) => CLAIMS.test(x)) || "";
export function themeChecks(t, now = new Date()) {
  const p = t.palette;
  const out = [];
  const add = (key, ok, hard = false) => out.push({ key, ok, hard });
  add("text", contrast(p.text, p.bg) >= 4.5, true);
  add("button", contrast(p.bg, p.accent) >= 3, true);
  add("muted", contrast(p.muted, p.bg) >= 3);
  add("headline", t.words.headline.length <= 34);
  add("tagline", t.words.tagline.length <= 120);
  if (t.on.offer) add("offer", Boolean(t.offer.text) && (!t.offer.ends || t.offer.ends >= todayIST(now)));
  add("banner", t.banner.src === "plain" || Boolean(bannerOf(t)));
  add("share", Boolean(t.seo.title && t.seo.desc));
  add("claims", !claimIn(t));
  return out;
}

// what the shop needs to draw a published theme (no admin-only fields)
export function publicTheme(t) {
  const { banner, ...rest } = t;
  return { ...rest, banner: { ...banner, url: bannerOf(t) } };
}
