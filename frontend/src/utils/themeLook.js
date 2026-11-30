// utils/themeLook.js — a Shop your IDENTEE collection's theme, the website's side (1 Dec 2026)
//
// The server checks and stores themes (server/utils/shopTheme.js — the same lists as here); the shop draws them
// (components/shop/theme/) and the admin edits them (pages/admin/shop/ThemeStudioPage.jsx).

export const FONTS = ["Cinzel", "Yatra One", "Playfair Display", "Marcellus", "Bebas Neue", "Anton", "Monoton", "Righteous", "Bungee", "Archivo Black", "Poppins"];
export const PATTERNS = { none: "None", "temple-arch": "Temple arches", "kolam-dots": "Kolam dots", "sun-rays": "Sun rays", "neon-grid": "Neon grid", stars: "Stars", "palm-lines": "Palm lines", halftone: "Halftone" };
export const CARDS = { soft: "Soft", glow: "Glow", "framed-gold": "Framed", "neon-outline": "Neon edge", plain: "Plain" };
export const EFFECTS = { none: "None", sparkles: "Sparkles", lamps: "Floating lamps", neon: "Neon flicker" };
export const SECTIONS = {
  offer: "Offer strip",
  hero: "Banner",
  badges: "Selling points",
  spotlight: "Spotlight tee",
  filters: "Filter bar",
  grid: "The tees",
  make: "Make your own",
  story: "Story",
  reviews: "Reviews",
  faq: "Questions",
  foot: "Closing line",
};
export const SORTS = { featured: "Pinned first, then newest", newest: "Newest", popular: "Best selling", price_asc: "Price low to high" };
export const PALETTE_NAMES = { bg: "Background", surface: "Boxes", text: "Words", muted: "Small words", accent: "Buttons", accent2: "Highlights" };

// the free ready-made looks (no AI): colours, font, pattern, cards, effect — the words and banner stay
export const PRESETS = [
  { name: "Temple gold", palette: { bg: "#120c06", surface: "#1f150b", text: "#fbf3e4", muted: "#b9a68a", accent: "#e0a537", accent2: "#f3d58a" }, font: "Yatra One", pattern: "kolam-dots", card: "framed-gold", effect: "lamps" },
  { name: "Festival bright", palette: { bg: "#fff7ec", surface: "#ffffff", text: "#2a1608", muted: "#7a5a40", accent: "#c2410c", accent2: "#a16207" }, font: "Poppins", pattern: "sun-rays", card: "soft", effect: "sparkles" },
  { name: "Royal night", palette: { bg: "#0b1026", surface: "#141b3a", text: "#f4f1ea", muted: "#a3a8c3", accent: "#c9a227", accent2: "#e9d8a6" }, font: "Playfair Display", pattern: "stars", card: "glow", effect: "sparkles" },
  { name: "Neon night", palette: { bg: "#0b0717", surface: "#170f2c", text: "#f7f4ff", muted: "#a79cc6", accent: "#2ee6d6", accent2: "#ff4fa3" }, font: "Righteous", pattern: "neon-grid", card: "neon-outline", effect: "neon" },
  { name: "Black & white street", palette: { bg: "#0e0e0e", surface: "#1a1a1a", text: "#f2f2f2", muted: "#9a9a9a", accent: "#f2f2f2", accent2: "#c8c8c8" }, font: "Bebas Neue", pattern: "halftone", card: "plain", effect: "none" },
  { name: "Clean minimal", palette: { bg: "#ffffff", surface: "#f4f4f2", text: "#141414", muted: "#6d6d6d", accent: "#141414", accent2: "#6d6d6d" }, font: "Archivo Black", pattern: "none", card: "plain", effect: "none" },
];

// festival dates to publish on (examples: the admin changes them as needed)
export const FESTIVALS = [
  { name: "Mandala season", from: "2026-11-16", to: "2027-01-14" },
  { name: "Christmas & New Year", from: "2026-12-20", to: "2027-01-02" },
  { name: "Pongal / Sankranti", from: "2027-01-12", to: "2027-01-17" },
  { name: "Republic Day sale", from: "2027-01-24", to: "2027-01-27" },
];

export const fontStack = (f) => `"${f}", "Poppins", Georgia, serif`;

// loads a theme's heading font from Google Fonts (once per font)
const loaded = new Set();
export function loadFont(font) {
  if (!font || loaded.has(font) || typeof document === "undefined" || !FONTS.includes(font)) return;
  loaded.add(font);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g, "+")}:wght@400;600;700&display=swap`;
  document.head.appendChild(link);
}

// the CSS variables a themed part of the page reads
export function themeVars(t) {
  const p = t.palette;
  return {
    "--t-bg": p.bg,
    "--t-surface": p.surface,
    "--t-text": p.text,
    "--t-muted": p.muted,
    "--t-accent": p.accent,
    "--t-accent2": p.accent2,
    "--t-font": fontStack(t.font),
    "--t-r": `${t.radius}px`,
    "--t-dark": t.banner.dark,
    "--t-hs": t.hs,
  };
}

// the props that put a page (or part of it) in the theme: className + style
export function themeShell(theme, extra = "") {
  const cls = ["th-page", `th-c-${theme.card}`, theme.effect === "neon" ? "th-neon" : "", theme.on.filters ? "" : "th-nofilters", theme.hoverBack ? "" : "th-noback", extra].filter(Boolean).join(" ");
  return { className: cls, style: themeVars(theme) };
}

// the banner picture the theme shows now ("" = plain colour)
export const bannerOf = (t) => t?.banner?.url ?? (t?.banner?.src === "plain" ? "" : t?.banner?.src === "upload" ? t.banner.uploadUrl || t.banner.aiUrl : t?.banner?.aiUrl || t?.banner?.uploadUrl || "");

// today in India ("2026-12-01") and the days an offer has left (0 = ended)
export const todayIST = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
export function daysLeft(ends, now = new Date()) {
  if (!ends) return Infinity;
  const ms = new Date(`${ends}T23:59:59+05:30`) - now;
  return ms < 0 ? 0 : Math.ceil(ms / 864e5);
}

// --- readability (WCAG contrast) and the page check (the same rules as the server's themeChecks) ---
const lum = (h) => {
  const n = parseInt(String(h).slice(1), 16);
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
// words that claim fabric or quality facts (the AI is told not to; a person may type a true one) — a reminder only
const CLAIMS = /\b(cotton|polyester|fabric|material|breathable|gsm|pigments?|fade[- ]?(free|proof|resistant)|long[- ]lasting)\b|\b100\s?%/i;
const textsOf = (t) => [...Object.values(t.words).flat(), t.seo.title, t.seo.desc, t.offer.text, ...t.faq.flatMap((f) => [f.q, f.a])].map(String);
const claimIn = (t) => textsOf(t).find((x) => CLAIMS.test(x)) || "";
// [{ key, ok, hard, text, tab }] — hard: Publish waits until it is fixed
export function themeChecks(t, now = new Date()) {
  const p = t.palette;
  const w = t.words;
  const r1 = contrast(p.text, p.bg);
  const r2 = contrast(p.bg, p.accent);
  const r3 = contrast(p.muted, p.bg);
  const out = [];
  const add = (key, ok, good, bad, tab, hard = false) => out.push({ key, ok, hard, text: ok ? good : bad, tab });
  add("text", r1 >= 4.5, "Words are easy to read", `Words are hard to read on the background (${r1.toFixed(1)}, needs 4.5)`, "colours", true);
  add("button", r2 >= 3, "Button words are easy to read", `Button words are hard to read (${r2.toFixed(1)}, needs 3)`, "colours", true);
  add("muted", r3 >= 3, "Small words are readable", `Small words are too faint (${r3.toFixed(1)}, needs 3)`, "colours");
  add("headline", w.headline.length <= 34, "Heading fits a phone", `Heading is long for a phone (${w.headline.length} letters, keep under 35)`, "words");
  add("tagline", w.tagline.length <= 120, "Line under the heading is short", `Line under the heading is long (${w.tagline.length} letters, keep under 120)`, "words");
  if (t.on.offer) add("offer", Boolean(t.offer.text) && (!t.offer.ends || t.offer.ends >= todayIST(now)), "Offer strip is ready", t.offer.text ? "The offer has ended, so the strip hides itself" : "The offer strip has no words", "offer");
  add("banner", t.banner.src === "plain" || Boolean(bannerOf(t)), "Banner picture is set", "No banner picture yet: make one with AI, upload one, or pick Plain colour", "banner");
  add("share", Boolean(t.seo.title && t.seo.desc), "Google / WhatsApp share words are filled", "Share title or text is empty", "where");
  const claim = claimIn(t);
  add("claims", !claim, "No fabric or quality claims", `The words make a fabric or quality claim — make sure it is true: “${claim.slice(0, 60)}”`, "words");
  return out;
}
