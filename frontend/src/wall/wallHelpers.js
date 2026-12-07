// IDENTEE Wall (4 Dec 2026) — the plain helpers of its pages (no React, no network), so they can be tested on their own
// (frontend/tests/wall.test.mjs). What the Wall is: server/services/wall.js.

export const WALL = { name: "IDENTEE Wall", short: "Wall", to: "/wall" };
export const postPath = (id) => `/wall/d/${id}`;
export const makerPath = (id) => `/wall/u/${id}`;
export const boardPath = (id) => `/wall/b/${id}`;
export const MY_WALL = "/wall/me";

export const WALL_TABS = [
  { key: "new", label: "New" },
  { key: "liked", label: "Most liked" },
  { key: "following", label: "Following" },
];
export const LIMITS = { title: 80, about: 300, tags: 5, comment: 300, boardName: 40, fileMb: 25, minSidePx: 600, printMb: 60 };
// (4 Dec 2026) a Wall tee's print file must be 4K: at least 3,840 px on its longer side (server/services/wall.js FOUR_K)
export const FOUR_K = 3840;

/** How many columns of designs fit a page this wide (px): 2 on a phone, up to 5 on a wide screen. */
export const columnsFor = (width) => (width >= 1320 ? 5 : width >= 1020 ? 4 : width >= 700 ? 3 : 2);

/**
 * The designs dealt into columns the way Pinterest does: each one goes to the column that is shortest so far, so the
 * columns end about level and the newest stay at the top, left to right. A design's height in a column is its own
 * shape (height / width; unknown: square) plus the room for its title line.
 * @returns columns: arrays of the same items, in order
 */
export function splitColumns(items, count, { footer = 0.34 } = {}) {
  const n = Math.max(1, Math.floor(count) || 1);
  const cols = Array.from({ length: n }, () => []);
  const tall = new Array(n).fill(0);
  for (const it of items || []) {
    let k = 0;
    for (let i = 1; i < n; i++) if (tall[i] < tall[k] - 1e-9) k = i;
    cols[k].push(it);
    const shape = it?.width > 0 && it?.height > 0 ? it.height / it.width : 1;
    tall[k] += Math.min(2.4, Math.max(0.5, shape)) + footer; // (a very tall or very wide picture is shown cropped: cardShape)
  }
  return cols;
}
/** The box a design is shown in on a card: its own shape, kept between a wide strip and a tall poster (CSS aspect-ratio). */
export function cardShape(item) {
  const shape = item?.width > 0 && item?.height > 0 ? item.height / item.width : 1;
  return `1 / ${Math.min(2.4, Math.max(0.5, shape)).toFixed(3)}`;
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date. */
export function timeAgo(date, now = Date.now()) {
  const t = new Date(date).getTime();
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) {
    const d = Math.floor(s / 86400);
    return `${d} day${d === 1 ? "" : "s"} ago`;
  }
  return new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** 1200 → "1.2k" (the counts beside the heart). */
export const shortCount = (n) => {
  const v = Math.max(0, Number(n) || 0);
  return v < 1000 ? String(v) : v < 10000 ? `${(v / 1000).toFixed(1).replace(/\.0$/, "")}k` : `${Math.round(v / 1000)}k`;
};

/** The tags as the customer typed them ("Christmas, team tees #red"), as they will be kept — the same rule as the server. */
export function tagsFrom(text) {
  const out = [];
  for (const raw of String(text ?? "").split(/[,\n#]+/)) {
    const tag = raw.replace(/\s+/g, " ").trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/g, "");
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= LIMITS.tags) break;
  }
  return out;
}

/** A picked file, checked before it is sent: what the customer is told when it can't be posted ("" = fine). */
export function fileProblem(file) {
  if (!file) return "Choose a picture.";
  if (!/^image\/(png|jpe?g|webp|avif)$/i.test(file.type || "") && !/\.(png|jpe?g|webp|avif|jfif)$/i.test(file.name || "")) return "That is not a picture we can use. Choose a PNG, JPG or WebP.";
  if (file.size > LIMITS.fileMb * 1024 * 1024) return `This picture is too large (over ${LIMITS.fileMb} MB). Choose a smaller one.`;
  return "";
}
/** …and once its size is known. */
export const sizeProblem = (width, height) => (Math.max(width || 0, height || 0) < LIMITS.minSidePx ? `This picture is small (${Math.max(width || 0, height || 0)} px). Post one at least ${LIMITS.minSidePx} px on its longer side, so it prints well on a tee.` : "");

/** A picked print file or tee picture, checked before it is sent ("" = fine). */
export function wallFileProblem(file) {
  if (!file) return "Choose a file.";
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type || "") && !/\.(png|jpe?g|webp|jfif)$/i.test(file.name || "")) return "That is not a picture we can use. Choose a PNG, JPG or WebP.";
  if (file.size > LIMITS.printMb * 1024 * 1024) return `This file is too large (over ${LIMITS.printMb} MB). Please save it smaller.`;
  return "";
}
/** A print file's size, checked: "" when it is 4K, else what the maker is told. */
export const fourKProblem = (width, height) =>
  Math.max(width || 0, height || 0) >= FOUR_K ? "" : `This print file is ${width || 0} × ${height || 0} px. Print files must be 4K: at least ${FOUR_K} px on the longer side.`;
/** A 4K print file sent for a smaller picture: the same shape (within 3 %), so the print is not stretched. */
export function sameShape(w1, h1, w2, h2, tolerance = 0.03) {
  const a = Number(w1) / Number(h1);
  const b = Number(w2) / Number(h2);
  return a > 0 && b > 0 && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a / b - 1) <= tolerance;
}

/**
 * What the tee post form still needs ("" = ready to send).
 * from "design": design (the checked My designs tee); from "own": garment, colour, sides
 * ({ front: { mockup, position }, left: { on, mockup, position }, … }).
 * (7 Dec 2026) No print file is sent with a post: the 4K print files are asked for when the tee is ordered.
 */
export function teePostProblem({ from, design, garment, colour, sides = {}, title, agree }) {
  if (from === "design") {
    if (!design) return "Choose one of your designs.";
  } else {
    if (!garment) return "Choose the tee style.";
    if (!colour) return "Choose the tee colour.";
    const used = ownSidesUsed(sides);
    if (!used.length) return "Add at least one side: a picture of the tee and where it prints.";
    for (const [side, s] of used) {
      // (5 Dec 2026) a sleeve's picture is optional; front and back need theirs
      const sleeve = side === "left" || side === "right";
      const word = sleeve ? `${side} sleeve` : side;
      if (!s.mockup && !sleeve) return `Add a picture of the tee's ${word}.`;
      if (!s.position) return `Choose where the ${word} print goes.`;
    }
    if (!used.some(([, s]) => s.mockup)) return "Add a picture of the tee's front or back, so others can see it.";
  }
  if (String(title || "").trim().length < 3) return "Give your tee a title.";
  if (!agree) return "Tick the box to let others order this tee.";
  return "";
}
/** The sides of a maker's own tee that print: front / back with a picture or a place, a sleeve ticked. */
export const ownSidesUsed = (sides = {}) =>
  Object.entries(sides).filter(([side, s]) => (side === "left" || side === "right" ? s?.on : s?.mockup || s?.position));

/** (7 Dec 2026) What a tee's maker still has to send ("" when nothing): the words on My Wall. */
export function filesNote(files) {
  const n = files?.waiting?.length || 0;
  if (!n) return "";
  if (!files.asked) return `When someone orders it, we'll ask you for its 4K print file${n === 1 ? "" : "s"}.`;
  const what = n === 1 ? "its 4K print file" : `its ${n} print files (4K)`;
  // (the team can ask before anyone orders it)
  if (files.ordered === false) return `Please send ${what}, so we can print it as soon as someone orders it.`;
  return `Ordered! Please send ${what} so we can print it.`;
}

/** The sizes a buyer picked ({ M: 2, L: 0 }) as the cart wants them: [{ size, qty }], in the tee's size order. */
export const pickedSizes = (qtys, sizes = []) =>
  sizes.map((size) => ({ size, qty: Math.max(0, Math.min(99, Math.floor(Number(qtys?.[size]) || 0))) })).filter((x) => x.qty > 0);

/** The feed's address for a tab, a search and a tag (so a view can be shared, and Back returns to it). */
export function wallAddress({ tab = "new", q = "", tag = "" } = {}) {
  const p = new URLSearchParams();
  if (tab && tab !== "new") p.set("tab", tab);
  if (String(q).trim()) p.set("q", String(q).trim());
  if (tag) p.set("tag", tag);
  const s = p.toString();
  return s ? `/wall?${s}` : "/wall";
}

/** A list after one of its designs changed (a like, a save): the same list with that design replaced. */
export const withPost = (list, id, change) => (list || []).map((p) => (p.id === id ? { ...p, ...(typeof change === "function" ? change(p) : change) } : p));

/**
 * "Put this on my tee": the Wall picture handed to the Design Room in the navigation state ({ picture }), checked
 * before it is used. null when there is none (or it is not a picture of ours).
 */
export function wallPictureFrom(state) {
  const p = state?.picture;
  if (!p || typeof p.url !== "string" || !p.url.trim() || p.url.length > 600 || typeof p.wall !== "string" || !p.wall) return null;
  const side = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.round(Number(n)) : 0);
  return { url: p.url.trim(), width: side(p.width), height: side(p.height), about: String(p.about || "").slice(0, 80), wall: p.wall.slice(0, 40), by: String(p.by || "").slice(0, 40), kind: "wall" };
}
