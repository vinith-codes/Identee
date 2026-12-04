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
    ...(mine ? { mine: true, status: p.status, reason: p.status === "rejected" ? p.reason || "" : "" } : {}),
  };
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
  const filter = { status: "approved" };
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
