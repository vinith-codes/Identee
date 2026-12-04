// IDENTEE Wall (4 Dec 2026) — the place where customers post their designs for everyone to look at, like, save to their
// own boards and put on a tee. The owner: "like pinterest … where the users can upload the designs". A design is shown to
// others only after the admin approves it; comments too.
//
// This file holds the Wall's rules as plain functions (no database), so they can be tested on their own:
// what a title, a tag, a comment and a board's name may be, and what the rest of the world is shown of a customer.

export const WALL_LIMITS = {
  title: 80,
  about: 300,
  tags: 5,
  tag: 24,
  comment: 300,
  boardName: 40,
  boards: 50, // boards one customer can have
  reason: 200, // why a design was not approved / why something is reported
  postsPerDay: 10,
  commentsPerDay: 60,
  minSidePx: 600, // a design's longer side: smaller than this prints soft even as a small logo
  pageMax: 48,
};

export const POST_STATES = ["waiting", "approved", "rejected"];
// (4 Dec 2026) the Wall shows only tees: the maker's finished tee, which anyone can order as it is. The older picture
// posts stay in the database but are shown nowhere.
export const ON_WALL = { status: "approved", kind: "tee" };
// a print file has to be 4K: its longer side at least 3,840 px (the same 4K as Prepare for print, FOUR_K there)
export const FOUR_K = 3840;
// the sides a maker's own tee can print on (5 Dec 2026: the sleeves too). A sleeve needs its 4K print file; a picture
// of the sleeve is optional (the owner's choice) — front and back need their picture.
export const OWN_SIDES = ["front", "back", "left", "right"];
export const SLEEVE_SIDES = ["left", "right"];
export const WALL_TABS = ["new", "liked", "following"];

const oneLine = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();

/** A design's title: one line, up to 80 characters. "" when nothing usable is left. */
export const cleanTitle = (v) => oneLine(v).slice(0, WALL_LIMITS.title).trim();
/** The words under a design / a comment / a reason: one line of plain text. */
export const cleanText = (v, max = WALL_LIMITS.about) => oneLine(v).slice(0, max).trim();

/**
 * A tag as it is kept: lower case, letters and numbers of any language, single dashes for spaces ("Team Tees" →
 * "team-tees", "#Christmas!" → "christmas"). "" when nothing is left.
 */
export function cleanTag(v) {
  return oneLine(v)
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-") // (\p{M}: the vowel signs of Tamil, Hindi, Malayalam … are part of the word)
    .replace(/^-+|-+$/g, "")
    .slice(0, WALL_LIMITS.tag)
    .replace(/-+$/g, "");
}

/** The tags of a design: from a list or one line ("christmas, team tees #red"), cleaned, no doubles, at most 5. */
export function cleanTags(v) {
  const list = Array.isArray(v) ? v : String(v ?? "").split(/[,\n#]+/);
  const out = [];
  for (const t of list) {
    const tag = cleanTag(t);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= WALL_LIMITS.tags) break;
  }
  return out;
}

/** A board's name, and the form it is compared by (so "Christmas" and "christmas " are one board). */
export const cleanBoardName = (v) => oneLine(v).slice(0, WALL_LIMITS.boardName).trim();
export const boardKey = (name) => cleanBoardName(name).toLowerCase();

/**
 * What everyone may see of a customer: a first name and their picture — never the email, the phone or the family name.
 * ("Vinith B" → "Vinith"; an email used as a name → the part before the @; nothing usable → "IDENTEE maker".)
 */
export function publicName(user) {
  const raw = oneLine(user?.name).split("@")[0];
  const first = raw.split(/[\s._]+/).find((w) => /\p{L}/u.test(w)) || "";
  const name = first.replace(/[^\p{L}\p{M}\p{N}'’-]/gu, "").slice(0, 24);
  return name ? name[0].toUpperCase() + name.slice(1) : "IDENTEE maker";
}
export const publicUser = (user) => (user ? { id: String(user._id), name: publicName(user), picture: user.profilePicture || "" } : { id: "", name: "IDENTEE maker", picture: "" });

/**
 * A design as the Wall shows it. `mine`: the viewer's own (they also see its state and why it was not approved).
 * @param flags { liked, saved } for the viewer
 */
export function shownPost(p, { author = null, liked = false, saved = false, mine = false } = {}) {
  if (!p) return null;
  return {
    id: String(p._id),
    image: p.image,
    width: p.width || 0,
    height: p.height || 0,
    title: p.title || "",
    about: p.about || "",
    tags: Array.isArray(p.tags) ? p.tags : [],
    likes: Math.max(0, p.likes || 0),
    saves: Math.max(0, p.saves || 0),
    comments: Math.max(0, p.comments || 0),
    at: p.approvedAt || p.createdAt || null,
    by: publicUser(author || (p.user && p.user._id ? p.user : null) || (p.user ? { _id: p.user } : null)),
    liked: Boolean(liked),
    saved: Boolean(saved),
    // a tee: its pictures, side by side (never its print files)
    ...(p.kind === "tee" ? { tee: { sides: teeSides(p.mockups), garmentType: p.garmentType || "", color: p.color || "" } } : {}),
    ...(mine ? { mine: true, status: p.status, reason: p.status === "rejected" ? p.reason || "" : "", ...(p.kind === "tee" ? { carts: Math.max(0, p.carts || 0), orders: Math.max(0, p.orders || 0) } : {}) } : {}),
  };
}

const SIDE_NAMES = { front: "Front", back: "Back", left: "Left sleeve", right: "Right sleeve" };
/** A tee's pictures in order: [{ side, label, url }] (sides without a picture left out). */
export const teeSides = (mockups) =>
  Object.keys(SIDE_NAMES)
    .filter((s) => typeof mockups?.[s] === "string" && mockups[s])
    .map((side) => ({ side, label: SIDE_NAMES[side], url: mockups[side] }));

/** Is a print file 4K? (`why`: the words the maker is told when it is not) */
export function fourKCheck(width, height) {
  const long = Math.max(Number(width) || 0, Number(height) || 0);
  if (!long) return { ok: false, why: "This file could not be read. Please choose another one." };
  if (long < FOUR_K) return { ok: false, why: `This print file is ${Math.round(Number(width) || 0)} × ${Math.round(Number(height) || 0)} px. Print files must be 4K: at least ${FOUR_K} px on the longer side.` };
  return { ok: true, why: "" };
}

/** Two pictures of the same shape (a 4K print file sent for a smaller picture must not stretch it): within 3 %. */
export function sameShape(w1, h1, w2, h2, tolerance = 0.03) {
  const a = Number(w1) / Number(h1);
  const b = Number(w2) / Number(h2);
  if (!(a > 0 && b > 0 && Number.isFinite(a) && Number.isFinite(b))) return false;
  return Math.abs(a / b - 1) <= tolerance;
}

/**
 * Where a print file sits in its print area (layout v2: % of the area's box, x / y = top left): as big as the area
 * allows, centred, from the top. [wCm, hCm]: the area; ratio: the picture's width / height.
 */
export function fitPrint([wCm, hCm], ratio) {
  const round = (n) => Math.round(n * 100) / 100;
  if (!(wCm > 0 && hCm > 0 && ratio > 0)) return { x: 0, y: 0, width: 100, height: 100 };
  let h = 100;
  let w = (ratio * h * hCm) / wCm;
  if (w > 100) {
    w = 100;
    h = (w * wCm) / (ratio * hCm);
  }
  return { x: round((100 - w) / 2), y: 0, width: round(w), height: round(h) };
}

/**
 * Is this address a file this customer sent to the Wall? `folder`: "wall-print" (print files) or "wall" (tee
 * pictures). Each customer's files are kept under their own folder (uploads/<folder>/<user id>/…), so nobody can
 * post another customer's file.
 */
export function ownWallFile(url, userId, folder) {
  const u = String(url || "");
  const id = String(userId || "");
  if (!/^[0-9a-f]{24}$/i.test(id) || !["wall", "wall-print"].includes(folder) || u.length > 400 || u.includes("..")) return false;
  if (new RegExp(`^/uploads/${folder}/${id}/[\\w.-]+$`).test(u)) return true;
  const cloud = String(process.env.CLOUDINARY_NAME || "").trim();
  return Boolean(cloud) && u.startsWith(`https://res.cloudinary.com/${cloud}/`) && new RegExp(`/identee/${folder}/${id}/[\\w.-]+$`).test(u);
}

const escHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/**
 * The email a maker gets when someone puts their Wall tee in a cart, or orders it. It never says who that was (the
 * owner's choice: "No name").
 * @param event "cart" | "order"; pieces: tees in this order; total: people (cart) / tees (order) so far
 */
export function makerEmail({ event, makerName = "", title, pieces = 1, total = 0, link, picture = "" }) {
  const hi = `Hi${makerName ? ` ${makerName}` : ""},`;
  const name = `“${title}”`;
  const order = event === "order";
  const subject = order ? `Someone ordered your design “${title}”` : `Someone added your design “${title}” to their cart`;
  const news = order ? `Someone just ordered ${pieces === 1 ? "a tee" : `${pieces} tees`} of your design ${name} on the IDENTEE Wall.` : `Someone just added your design ${name} to their cart on the IDENTEE Wall.`;
  const sofar = order ? (total > 0 ? `${total} tee${total === 1 ? "" : "s"} of it ordered so far.` : "") : total > 0 ? `${total} ${total === 1 ? "person has" : "people have"} added it to their cart so far.` : "";
  const cheer = order ? "Your design is going to be worn. Thank you for sharing it!" : "People like what you made. Keep sharing your designs!";
  const text = [hi, "", news, sofar, "", cheer, "", `See your design: ${link}`, "", "IDENTEE"].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a;max-width:560px">
<h2 style="margin:0 0 6px;color:#8A6F2E;font-size:20px">${order ? "Your design was ordered!" : "Your design is in a cart!"}</h2>
<p style="margin:0 0 12px">${escHtml(hi)} ${escHtml(news)}${sofar ? ` ${escHtml(sofar)}` : ""}</p>
${picture ? `<img src="${escHtml(picture)}" alt="Your tee" width="260" style="width:260px;max-width:60%;border-radius:12px;border:1px solid #eee;margin:0 0 12px">` : ""}
<p style="margin:0 0 16px">${escHtml(cheer)}</p>
<p style="margin:0 0 18px"><a href="${escHtml(link)}" style="display:inline-block;background:#141110;color:#F0D585;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">See your design</a></p>
<p style="margin:0;color:#888;font-size:12px">You get this email because you posted this design on the IDENTEE Wall. We never share who added or ordered it.</p>
</div>`;
  return { subject, text, html };
}

/** A comment as it is shown (the viewer's own waiting ones carry `waiting`). */
export const shownComment = (c, author = null, mine = false) => ({
  id: String(c._id),
  text: c.text,
  at: c.createdAt || null,
  by: publicUser(author || (c.user && c.user._id ? c.user : null) || (c.user ? { _id: c.user } : null)),
  ...(mine ? { mine: true } : {}),
  ...(c.status !== "approved" ? { waiting: true } : {}),
});

/** A page request, kept within sane numbers. */
export function pageOf(query, { limit = 24 } = {}) {
  const page = Math.max(1, Math.min(500, parseInt(query?.page, 10) || 1));
  const size = Math.max(1, Math.min(WALL_LIMITS.pageMax, parseInt(query?.limit, 10) || limit));
  return { page, limit: size, skip: (page - 1) * size };
}

/** What the customer typed in the search box, as a safe pattern for titles and tags (null: nothing to search). */
export function searchPattern(q) {
  const words = oneLine(q).slice(0, 60).trim();
  if (words.length < 2) return null;
  return new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, ".*"), "i");
}

/** Which designs the feed asks the database for. `following`: ids of the people the viewer follows. */
export function feedFilter({ q = "", tag = "", user = "", following = null } = {}) {
  const filter = { ...ON_WALL };
  const t = cleanTag(tag);
  if (t) filter.tags = t;
  const pattern = searchPattern(q);
  if (pattern) filter.$or = [{ title: pattern }, { tags: cleanTag(q) || "\u0000" }, { about: pattern }];
  if (user) filter.user = user;
  if (Array.isArray(following)) filter.user = { $in: following };
  return filter;
}
export const feedSort = (tab) => (tab === "liked" ? { likes: -1, approvedAt: -1 } : { approvedAt: -1, _id: -1 });

/** Is a picture big enough to post? (`why`: the words the customer is told when it is not) */
export function sizeCheck(width, height) {
  const long = Math.max(Number(width) || 0, Number(height) || 0);
  if (!long) return { ok: false, why: "This picture could not be read. Please choose another one." };
  if (long < WALL_LIMITS.minSidePx) return { ok: false, why: `This picture is small (${long} px). Please post one at least ${WALL_LIMITS.minSidePx} px on its longer side, so it prints well on a tee.` };
  return { ok: true, why: "" };
}

// (4 Dec 2026) the words a buyer is told when they try to change a Wall tee
export const WALL_LOCKED = "This tee is from the IDENTEE Wall, so it can't be changed. Pick your sizes and order it as it is.";

/** A Wall tee's design as its buyer may see it: no picture addresses, no print files (only where things print). */
export function lockedView(doc) {
  const d = doc?.toJSON ? doc.toJSON() : { ...doc };
  return {
    ...d,
    elements: (d.elements || []).map((e) => ({ type: e.type, position: e.position, side: e.side, ...(e.spot ? { spot: { label: e.spot.label, side: e.spot.side } } : {}) })),
    locked: "wall",
  };
}
