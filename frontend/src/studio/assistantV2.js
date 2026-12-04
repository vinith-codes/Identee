// studio/assistantV2.js — the Assistant v2 helpers (7 Nov 2026, docs/ASSISTANT_V2_PLAN.md)
//
// Pure functions the chat and the page share: the first screen, the concept sheets kept in a chat, picks by number
// ("3, 6 and 9", "the second one"), and which print area a concept's piece goes on.
import { areaFor, areaInWords } from "./aiOps";
import { MAX_SPOTS, areaBoxCm, elementToSpot, isSpotKey, panelFor, spotsIn } from "./panelModel";
// (placementHint / shrinkForHint: where a concept's print goes and how big, from its own words — round 4)
// (placementHint / shrinkForHint: where a concept's print goes and how big, from its own words — round 4)

export const HELLO_V2 = "Hi! Tell me what you want on your tee — an idea, an occasion, a picture, words — and I’ll design it with you.";
export const SUGGESTIONS = ["Designs for my college fest", "Draw a lion with a cricket bat", "A slogan for my team"];
// Starters that sell (round 3, 7 Nov 2026): the first chip follows the season in India, the other two stay evergreen
const SEASON = [
  [1, "A Pongal tee for my family"],
  [2, "A Valentine's couple tee"],
  [3, "Designs for our college fest"],
  [4, "A farewell tee for our batch"],
  [5, "A summer trip tee for my gang"],
  [6, "A tee for my cricket team"],
  [7, "Designs for our office team"],
  [8, "An Independence Day tee"],
  [9, "A tee for our Onam celebration"],
  [10, "A Diwali tee for my family"],
  [11, "Designs for my cafe staff"],
  [12, "A New Year 2027 tee for our group"],
];
export const suggestionsFor = (date = new Date()) => {
  const m = date.getMonth() + 1;
  const first = (SEASON.find(([month]) => month === m) || SEASON[0])[1];
  return [first, "Draw a lion with a cricket bat", "A slogan for my team"];
};
export const CONCEPTS_PER_SHEET = 3;
export const PIECES = ["front", "back", "sleeve", "sleeve2"];
// a piece in the chat's words: "sleeve2" is the right sleeve (21 Nov 2026)
export const pieceName = (piece) => (piece === "sleeve2" ? "right sleeve" : piece);

const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0] || "");
/**
 * (22 Nov 2026) What the Assistant says about where a picked concept's pieces went — in plain words. The old sentence
 * read "the back as 1 prints … The front, back, sleeve and right sleeve is in 2 separate prints (…), a print of its own
 * (…)". Now each piece is said once, with its prints:
 *   " — the front as 2 prints (Front 1 and Front 2), the back (Back 1), the left sleeve (Left sleeve 1) and the right
 *     sleeve (Right sleeve 1). Each is where it is on the concept you picked — move, resize or remove any of them on
 *     its own."
 * @param pieces  [{ piece, prints: [labels] | null (not cut into prints: it is on a print area), area: its label }]
 * @param measured  the prints were put where the concept sheet has them (else: where they sit in the drawing)
 * @returns the words that follow "… is on your tee" (they start with " — " or ".", and end with a full stop)
 */
export function placedWords(pieces, measured) {
  const both = pieces.some((p) => p.piece === "sleeve2");
  const name = (piece) => (piece === "sleeve" && both ? "left sleeve" : pieceName(piece));
  const said = pieces.map((p) => (p.prints?.length > 1 ? `the ${name(p.piece)} as ${p.prints.length} prints (${listed(p.prints)})` : p.prints?.length ? `the ${name(p.piece)} (${p.prints[0]})` : p.area || `the ${name(p.piece)}`));
  const prints = pieces.flatMap((p) => p.prints || []);
  const list = pieces.length > 1 || prints.length ? ` — ${listed(said)}.` : ".";
  if (!prints.length) return list;
  const where = measured ? "where it is on the concept you picked" : "where it sits on the tee";
  return `${list} ${prints.length > 1 ? `Each is ${where} — move, resize or remove any of them on its own.` : `It is ${where} — move, resize or remove it.`}`;
}

// Round 6 (8 Nov 2026): a start with no typing — three taps make the brief; and the way to a person
export const STARTER_CHIP = "Help me start (3 taps)";
export const BROWSE_CHIP = "Browse ideas";
export const ASK_TEAM = "Ask the IDENTEE team";
export const STARTER = {
  who: { ask: "Who is the tee for?", options: ["Me", "My team or group", "My shop or business", "A gift"] },
  what: {
    ask: "What is it for?",
    options: {
      Me: ["Everyday wear", "A trip", "My college", "Making a statement"],
      "My team or group": ["Cricket or sports", "College fest", "Office team", "A trip or reunion"],
      "My shop or business": ["Staff uniform", "Cafe or restaurant", "Brand merchandise", "An event"],
      "A gift": ["A birthday", "A couple", "A farewell", "A family occasion"],
    },
  },
  mood: { ask: "What look?", options: ["Bold", "Minimal", "Funny", "Classy"] },
};
/** The step a starter card is on: "who" → "what" → "mood" → null when all three are picked. */
export const starterStep = (s = {}) => (!s.who ? "who" : !s.what ? "what" : !s.mood ? "mood" : null);
/** The options for that step (the second step depends on the first answer). */
export const starterOptions = (s = {}) => {
  const step = starterStep(s);
  if (!step) return [];
  return step === "what" ? STARTER.what.options[s.who] || STARTER.what.options.Me : STARTER[step].options;
};
/** The three answers as one brief the brain understands. */
export function starterBrief({ who, what, mood }) {
  const look = String(mood || "bold").toLowerCase();
  const thing = String(what || "").toLowerCase();
  const line =
    who === "My team or group"
      ? `Design a ${look} tee for my team or group — ${thing}.`
      : who === "My shop or business"
        ? `Design ${look} tees for my shop or business — ${thing}.`
        : who === "A gift"
          ? `Design a ${look} tee as a gift — ${thing}.`
          : `Design a ${look} tee for me — ${thing}.`;
  return `${line} Show me three concepts; ask me for any name or words you need.`;
}

/** The start of a v2 chat: one line, the three-tap start and three suggestions (they go to the brain when tapped). */
export const firstMessagesV2 = (date = new Date()) => [{ from: "bot", text: HELLO_V2 }, { chips: [STARTER_CHIP, BROWSE_CHIP, ...suggestionsFor(date)], smart: true }];

/** Is this chat still the untouched start (nothing said yet)? Then it may be swapped for the v2 start. */
export const isUntouchedStart = (messages) => Array.isArray(messages) && messages.length <= 3 && !messages.some((m) => m.from === "me" || m.pending || m.sheet || m.designs);

/** The concept sheets in a chat, oldest first: [{ url, width, height, brief, numberFrom, concepts: [{ n, title, … }], developed: [n] }] */
export const sheetsFromChat = (messages) => (Array.isArray(messages) ? messages : []).filter((m) => m?.sheet?.url).map((m) => m.sheet);

/** The number the next sheet's first concept gets (4 after one sheet of three). */
export const nextConceptNumber = (sheets) => sheets.reduce((n, s) => Math.max(n, (s.numberFrom || 1) + (s.concepts?.length || 0)), 1);

/** How many concepts exist across the sheets. */
export const conceptCount = (sheets) => sheets.reduce((n, s) => n + (s.concepts?.length || 0), 0);

/** The sheet and the concept with this number, or null. */
export function findConcept(sheets, n) {
  for (const sheet of sheets) {
    const concept = (sheet.concepts || []).find((c) => Number(c.n) === Number(n));
    if (concept) return { sheet, concept };
  }
  return null;
}

/** The pieces a concept has (the ones with a print). */
export const piecesOf = (concept) => PIECES.filter((p) => concept?.[p]);

/**
 * "3, 6 and 9" / "the second one" / "1-3" / "all" → concept numbers (1-based), in the order said, no repeats.
 * (the same rules as the server's services/assistantBrain.js parsePicks)
 */
export function parsePicks(text, max = 12) {
  const t = String(text || "").toLowerCase();
  if (!t.trim()) return [];
  if (/\b(all|every one|all of them)\b/.test(t)) return Array.from({ length: Math.min(max, 12) }, (_, i) => i + 1);
  const words = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, fifth: 5, "5th": 5, sixth: 6, "6th": 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: max };
  const out = [];
  const add = (n) => {
    if (Number.isInteger(n) && n >= 1 && n <= max && !out.includes(n)) out.push(n);
  };
  for (const m of t.matchAll(/\b(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\b/g)) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a <= b && b - a < 12) for (let n = a; n <= b; n++) add(n);
  }
  for (const m of t.replace(/\b\d{1,2}\s*(?:-|–|to)\s*\d{1,2}\b/g, " ").matchAll(/(?<![\d.])(\d{1,2})(?![\d.%:])/g)) add(Number(m[1]));
  if (!out.length) for (const [w, n] of Object.entries(words)) if (new RegExp(`\\b${w}\\b`).test(t)) add(n);
  return out;
}

/** A bare pick ("2", "3 and 6", "the second one"): answered without the brain, as a develop step. */
export const isBarePick = (text, max) => {
  const t = String(text || "").trim().toLowerCase();
  if (!t || t.length > 40 || !max) return false;
  if (!parsePicks(t, max).length) return false;
  return /^(the\s+)?(\d{1,2}|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|all)(\s*(,|and|&|\+|or|,\s*and)\s*(\d{1,2}|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last))*(\s*(one|ones|please|pls|suit me|suits me|is good|are good|looks? good))?[.! ]*$/.test(t);
};

/** The act for a typed message in v2: a bare pick becomes a develop step straight away (free, instant); the rest goes to the brain. */
export function assistAct(text, messages) {
  const total = conceptCount(sheetsFromChat(messages));
  if (total && isBarePick(text, total)) return { type: "assist", text, steps: [{ type: "develop", picks: parsePicks(text, total), sheet: null, pieces: null }] };
  return { type: "assist", text };
}

/**
 * Where and how big a concept's print goes, read from its own words (round 4, 8 Nov 2026 — the brain writes
 * "small left-chest badge", "large centre-front artwork", "full-back lettering"):
 * { area: "chest" | "full" | an area key | null, size: "small" | "large" | null }
 * positions (free placement phase 1, 14 Nov 2026): with the garment's areas, a place named in words is that area's
 * key — "a small nape logo" → "nape", "words across the lower back" → "lower-back" (aiOps.areaInWords) — but only
 * when the whole piece (it is ONE drawn picture) suits that place: see wholePieceFits. Otherwise the old reading.
 */
export function placementHint(text, positions = null) {
  const t = String(text || "").toLowerCase();
  // (21 Nov 2026, live test) several prints in different places of one side — "small ID logo on the left chest,
  // brush strokes rising from the lower hem, a tag just above the hem" — are ONE picture laid out like that side:
  // it goes on the side's whole print area ("whole"), never into the chest spot one of its parts names
  if (spreadOut(t)) return { area: "whole", size: null };
  const chest = /left[- ]chest|right[- ]chest|chest (badge|logo|emblem|crest|pocket|icon|mark)|pocket[- ]?(size|print|logo)|(badge|logo|emblem|crest|icon|monogram)\b[^.]{0,30}\b(on|at|over) the chest/.test(t);
  const full = /full[- ](back|front)|\b(covers?|covering|across) the (whole|full|entire)|edge[- ]to[- ]edge/.test(t);
  const small = /\b(small|tiny|little|subtle|minimal|pocket[- ]?size|discreet)\b/.test(t);
  const large = /\b(large|big|huge|bold|oversized|statement|full[- ](back|front))\b/.test(t);
  const size = small && !large ? "small" : large ? "large" : null;
  const named = positions ? areaInWords(t, positions) : null;
  const spot = named && wholePieceFits(named, t, size) ? named.key : null;
  return { area: spot || (chest ? "chest" : full ? "full" : null), size };
}

const LETTERING = /\b(words?|text|names?|lettering|letters|slogan|quote|tagline|wordmark|script|title|initials|numbers?)\b/;
const MARK = /\b(small|tiny|little|mini|subtle|minimal|discreet|logo|badge|emblem|crest|icon|mark|monogram|initials|symbol|tag)\b/;
/**
 * Does a concept's whole piece go on the place its words name? Only when the words are about that one print and
 * suit the place, so a big picture is never squeezed into a strip or a logo spot named in passing:
 *   - the side's main place (Centre Front, Full Back, a sleeve): yes;
 *   - one thing only: no second thing after a comma, "with", "plus" or "and a / the …" ("a roaring lion with KINGS
 *     XI on the chest line", "phoenix rising, the name small at the nape", "the team name across the shoulders and a
 *     big number" are big pictures, not a strip or a nape mark);
 *   - never "big" / "bold", unless the place is a big print itself (Full Front, Centre Back: 900 cm² or more);
 *   - a strip (one side 2.5 times the other or more: Chest Line, Top Back, Lower Back, the vertical strips) only for
 *     lettering — words, a name, a slogan;
 *   - a logo spot (200 cm² or less: Back Neck, Lower Left / Right, the chests) only for a small mark — "small",
 *     a logo, a badge, an icon.
 */
// the places on one side of a tee a piece's words can name; two or more different ones = a laid-out side
const PLACES = [/\bchest\b/, /\bhem\b|\bbottom\b|\blower\b/, /\bside\b|\bflank\b/, /\bcollar\b|\bneck\b|\bnape\b/, /\bshoulders?\b/, /\bcorner\b/];
export const spreadOut = (text) => PLACES.filter((re) => re.test(String(text || "").toLowerCase())).length >= 2;

function wholePieceFits(p, t, size) {
  if (p.main) return true;
  const [w, h] = p.cm?.standard || [0, 0];
  if (!w || !h) return false;
  if (/[,;+]|\b(with|plus)\b|\b(and|&) (a|an|the|its|his|her|their|some|\d+)\b/.test(t)) return false;
  if (size === "large" && w * h < 900) return false;
  if (Math.max(w, h) / Math.min(w, h) >= 2.5) return LETTERING.test(t);
  if (w * h <= 200) return MARK.test(t);
  return true;
}

/**
 * The print area for a concept's piece: front → centre front (or the main front area), back → full back (or the
 * main back area), sleeve → the left sleeve, else the right one. A taken area falls back the way the AI's own
 * drawings do (aiOps.areaFor). used: area keys that already carry a print the piece must not cover.
 * hint: placementHint() of the concept's words — a chest badge goes on a chest area when the tee has one, a place
 * named in words (hint.area = its key: "nape", "lower-left") on that area when it is on this piece's side.
 */
// sleeve2 (21 Nov 2026): the right sleeve of a concept with a print on each sleeve ("sleeve" is then the left one)
export function pieceArea(piece, positions = [], used = [], hint = null) {
  const has = (key) => positions.some((p) => p.key === key);
  const sleeve = /^sleeve/.test(piece);
  const onPiece = (p) => (sleeve ? p.side === "left" || p.side === "right" : p.side === piece);
  const namedKey = positions.find((p) => p.key === hint?.area && onPiece(p))?.key || null;
  const chestKey = hint?.area === "chest" && piece === "front" ? ["left-chest", ...positions.filter((p) => p.side === "front" && /chest|pocket/.test(p.key)).map((p) => p.key)].find(has) : null;
  // a laid-out side (hint "whole"): the side's whole print area — Full Front / Full Back — else its main area
  const wholeKey = hint?.area === "whole" && !sleeve ? [piece === "back" ? "full-back" : "full-front"].find(has) || null : null;
  const want =
    wholeKey ||
    namedKey ||
    chestKey ||
    (sleeve
      ? [...(piece === "sleeve2" ? ["right-sleeve", "left-sleeve"] : ["left-sleeve", "right-sleeve"]), ...positions.filter((p) => /sleeve/.test(p.key)).map((p) => p.key)].find(has)
      : piece === "back"
        ? ["full-back", positions.find((p) => p.side === "back" && p.main)?.key, positions.find((p) => p.side === "back")?.key].find(has)
        : ["centre-front", positions.find((p) => p.side === "front" && p.main)?.key, positions.find((p) => p.side === "front")?.key].find(has));
  if (!want) return null;
  return areaFor(want, positions, used) || positions.find((p) => p.key === want) || null;
}

/**
 * A "small" print on a big (main) area: a little over half the size, near the top, as a chest badge sits —
 * the item as aiElement() made it (x, y, width, height in % of the area) made smaller. A turned (sleeve-strip)
 * item or a small area is left as it is.
 */
export function shrinkForHint(el, pos, hint, factor = 0.55) {
  if (!el || hint?.size !== "small" || !pos?.main || el.rotation) return el;
  const width = el.width * factor;
  const height = el.height * factor;
  return { ...el, width, height, x: 50 - width / 2, y: Math.max(4, Math.min(50 - height / 2, 12)) };
}

/** The concept under a tap on the sheet picture: the tees sit side by side, left to right. x = 0..1 across the picture. */
export function conceptAtX(x, concepts = []) {
  if (!concepts.length || !(x >= 0 && x <= 1)) return null;
  const i = Math.min(concepts.length - 1, Math.floor(x * concepts.length));
  return concepts[i]?.n ?? null;
}

/**
 * The picture already on the tee that a matching piece or colourways start from (round 5, 8 Nov 2026): an AI-made
 * or uploaded picture stored with us (not library art), the front side first, then the back, then the sleeves.
 * @returns {{ url, position, label } | null}
 */
export function aiPictureOnTee(elements = [], positions = []) {
  const rank = { front: 0, back: 1, left: 2, right: 3 };
  const sideOf = (key) => positions.find((p) => p.key === key)?.side || "other";
  const pics = elements
    .filter((e) => e?.type === "image" && e.src && /\/uploads\//.test(e.src) && !e.artDesignId)
    .sort((a, b) => (rank[sideOf(a.position)] ?? 9) - (rank[sideOf(b.position)] ?? 9));
  const e = pics[0];
  if (!e) return null;
  return { url: e.src, position: e.position, label: positions.find((p) => p.key === e.position)?.label || "the tee" };
}

/**
 * A featured sheet (Browse ideas, round 7) as a sheet in this chat: numbered on from the sheets already here, so
 * "2" picks from it like any other sheet (its picture is one of our uploads, so a pick develops from it as usual).
 */
export const ideaSheet = (idea, numberFrom = 1) => ({
  url: idea.url,
  width: idea.width || 1536,
  height: idea.height || 864,
  numberFrom,
  brief: idea.brief || "",
  concepts: (idea.concepts || []).slice(0, CONCEPTS_PER_SHEET).map((c, i) => ({ n: numberFrom + i, ...c })),
  developed: [],
  fromIdeas: true,
});

/**
 * (21 Nov 2026) A part of a copied tee's side where the server found it on the customer's photo (`part.at`: its top
 * below the collar seam, its centre to the VIEWER's right of the centre line, its size — in front lengths, collar seam to
 * hem = 1), as % of the print area `area` (areaBoxCm) on a tee whose side is `len` cm long: the part fitted inside that
 * box, keeping its own shape, centred. One scale for every part (the side's length), so the layout keeps its shape.
 * null when the part wasn't found (it stays where the drawing put it).
 */
export const CENTRE_SNAP = 0.1;
// (22 Nov 2026, the Mountain trek test) A small part near the tee's side — a hem tag, a small logo — stays whole on the
// tee's FACE. A mockup's tee is drawn flat, a straight rectangle; our 3D tee is worn-shaped: it narrows towards the hem
// (frame.hemHalf) and turns away at its sides. "EST. 2026" near the hem ran round the side seam, its last figure on
// the side. So a part narrower than SMALL_SHARE of the tee is moved in until its outer edge is at FACE_SHARE of the
// tee's half-width at its own height (the tee narrows from NARROWS_FROM of the way down). A wide part — strokes that
// run to the side on the mockup — is left exactly where the mockup has it.
// (0.75: the 3D body is rounded like a barrel — at 0.85 of its half-width the last figure of the tag still curled
// away, the first try of this fix; at 0.75 the tag reads whole from the front.)
export const FACE_SHARE = 0.75;
const SMALL_SHARE = 0.4;
const NARROWS_FROM = 0.35;
export function photoPlace(part, side, area, frame) {
  const at = part?.at;
  const { len, drop, half, full, hemHalf } = frame || {};
  if (!at || at.inCollar || !len || !area?.w || !area?.h) return null;
  // "outline" (21 Nov 2026, the owner: "what we see in the mockup the same in the 3D tee"): a share of the tee as it
  // LOOKS — down from its top (the 3D tee's top is `drop` above its collar line) to its hem, across its body's
  // half-width (prints are pressed straight on). "shoulder": from the top of the shoulders in the size chart's length.
  // Else: the collar seam to the hem.
  const outline = at.from === "outline";
  const shoulder = at.from === "shoulder";
  const above = outline ? drop : shoulder && full ? full - len : 0;
  if (above == null) return null;
  const unit = outline || shoulder ? above + len : len;
  const across = outline ? half : unit;
  if (!unit || !across) return null;
  const top = at.d * unit - above;
  const boxW = at.w * across;
  const boxH = at.h * unit;
  const shape = (part.width || 1) / (part.height || 1);
  // the part keeps its own shape, inside the box — and grows up to 30 % past it on its other side, so a mockup tee cut
  // wider than ours (sheet 0.32 as wide as long, our 3D tee 0.28) doesn't squeeze a tall print: its top and bottom stay
  // where the mockup has them (21 Nov 2026: gold strokes from the chest to the hem came out at 80 %; with 15 % the tall
  // "IDENTEE" down the back of a live test still came out at 92 %, starting low — the tee's width difference and the
  // part's own clear edge together)
  // A whole picture (`part.whole`: a trend's poster, 23 Nov 2026) doesn't grow: it stays inside the mockup's box, so it
  // is as WIDE as the mockup shows. (The first real GTA mockup: grown to the mockup's height, the back poster came out
  // 40.8 cm wide on our narrower tee — side to side, round the 3D tee's edges; the mockup has it at three quarters of
  // the body's width.)
  const fit = boxW / boxH > shape ? boxH * shape : boxW;
  const grow = part.whole ? 1 : Math.min(1.3, Math.max(boxW / fit, boxH / (fit / shape)));
  const w = fit * grow;
  const h = w / shape;
  // (21 Nov 2026, the owner: "the back also should be in centre") a print the mockup has on the centre line — its
  // middle within a tenth of the tee's half-width of it, about 2 cm — goes exactly on it: the reading of a box on the
  // sheet is a little off (the full-tee test's tall back print came out 1 cm to one side)
  let centreR = (Math.abs(at.r) < CENTRE_SNAP ? 0 : at.r) * across; // viewer's right of the centre line
  if (outline && hemHalf > 0 && w < SMALL_SHARE * 2 * across) {
    const down = Math.min(1, Math.max(0, ((top + boxH / 2) / len - NARROWS_FROM) / (1 - NARROWS_FROM)));
    const here = across - Math.max(0, across - hemHalf) * down; // the tee's half-width at the part's own height
    const most = here * FACE_SHARE - w / 2;
    if (most > 0 && Math.abs(centreR) > most) centreR = Math.sign(centreR) * most;
  }
  // the print area's left edge as the viewer sees it (the front: + across is the wearer's left = the viewer's right;
  // the back is seen from behind: the wearer's left is the viewer's left) — its file runs left to right the same way
  const areaLeft = (side === "back" ? -area.across : area.across) - area.w / 2;
  return { x: ((centreR - w / 2 - areaLeft) / area.w) * 100, y: ((top + (boxH - h) / 2 - area.down) / area.h) * 100, width: (w / area.w) * 100, height: (h / area.h) * 100 };
}

// (4 Dec 2026) "Copy the design" on a photo of a tee: is the copy a whole side of a tee, to be laid out as on that tee
// (each part found on the photo and put where it is there — the server's makeAiDesign `layout`)? When the photo
// reading saw a garment, and the copy goes on ONE of a side's big print areas. A logo copied to the left chest, a
// poster, a sticker: no — it goes on its print area as before (and the server is not asked to measure, which takes
// about 10 seconds).
export const WHOLE_SIDE_AREAS = ["centre-front", "full-front", "full-back", "centre-back"];
const GARMENT_WORDS = /\b(tee|tees|t-?shirts?|shirts?|hoodies?|jerseys?|sweatshirts?|polos?|kurtas?|garments?|tops?)\b/i;
export const copyIsTeeSide = (act, pos, areas = 1) => act?.job === "copy" && areas <= 1 && !!pos && WHOLE_SIDE_AREAS.includes(pos.key) && (pos.side === "front" || pos.side === "back") && GARMENT_WORDS.test(`${act.seen || ""} ${act.design || ""}`);

/**
 * (21 Nov 2026) A laid-out side cut into its separate parts by the server (the chest logo, the strokes with their words,
 * the hem tag): each part is put where it sits in the whole picture (`el`: the whole picture as it would go on the
 * print area `pos`), then made a print of its own in a free place, keeping its cm place on the tee size `size`.
 * @param parts  [{ url, width, height, x, y, w, h }] (x … h: 0–1 of the whole picture)
 * @returns { elements, spots: [{ key, label, elId, url }] }, or null when any part can't be (the tee's free places
 *          run out, a turned picture) — the whole picture goes on the print area then
 */
export function partsAsSpots(els, el, allParts, pos, { positions, garment, size, maxPrint = null, makeId }) {
  // (a part inside the collar ring — a neck label the picture AI drew — is never printed: IDENTEE's own label goes there)
  const parts = (allParts || []).filter((p) => !p?.at?.inCollar);
  if (!parts.length || el.rotation || spotsIn(els).length + parts.length > MAX_SPOTS) return null;
  // (a part found on the customer's photo goes where it is there: photoPlace)
  const area = areaBoxCm(pos, size, garment);
  const panel = panelFor(garment, size);
  const len = panel?.[pos.side]?.len || null;
  // (each part is marked as the AI's laid-out side, so making that side again replaces them — also after an Undo)
  const partEls = parts.map((p, i) => ({
    id: makeId(),
    type: "image",
    src: p.url,
    aiLayout: pos.side,
    position: pos.key,
    side: pos.side,
    rotation: 0,
    zIndex: (el.zIndex || 1) + i,
    ...(photoPlace(p, pos.side, area, { len, drop: panel?.[pos.side]?.drop, half: panel?.bodyHalf, full: panel?.length, hemHalf: panel?.[pos.side]?.w / 2 }) || { x: el.x + p.x * el.width, y: el.y + p.y * el.height, width: p.w * el.width, height: p.h * el.height }),
    pxW: p.width,
  }));
  let next = [...els, ...partEls];
  for (const pe of partEls) next = elementToSpot(next, pe.id, { positions, garment, size, maxPrint, free: true });
  const spots = partEls.map((pe, i) => {
    const now = next.find((e) => e.id === pe.id);
    return now && isSpotKey(now.position) ? { key: now.position, label: now.spot?.label || now.position, elId: pe.id, url: parts[i].url } : null;
  });
  if (spots.some((sp) => !sp) || new Set(spots.map((sp) => sp.key)).size !== spots.length) return null;
  // the parts were one print area's layout, which grows with the tee size: they all grow with it ("G"), so the layout
  // keeps its shape on every size (a small logo alone would keep its cm, "F")
  const keys = new Set(spots.map((sp) => sp.key));
  next = next.map((e) => (keys.has(e.position) && e.spot && e.spot.scale !== "G" ? { ...e, spot: { ...e.spot, scale: "G" } } : e));
  return { elements: next, spots };
}

/**
 * (21 Nov 2026) A sleeve piece put where it sits on the concept's sleeve on the sheet (photoMeasure.js measureSleeve:
 * top / bottom along the sleeve from the shoulder seam (0) to the hem (1), width = the share of the sleeve it covers):
 * a print of its own in a free place on that sleeve, with the Assistant's free lines (no print limits, only the sleeve).
 * It keeps its shape: as tall as on the sheet, unless that makes it more than 30 % wider than the sheet shows (then
 * as wide as that), and never wider than the sleeve.
 * @param el     the piece as aiElement put it on the sleeve's print area `pos`
 * @param place  { top, bottom, width? }
 * @param shape  the piece's width / height
 * @returns { elements, key, label } or null (no free place left, a turned piece, no sleeve) — it stays on `pos` then
 */
export function sleeveAsSpot(els, el, place, pos, { positions, garment, size, maxPrint = null, piece = "sleeve", shape = 1 }) {
  if (!place || !(place.bottom > place.top) || el.rotation || !(shape > 0)) return null;
  if (spotsIn(els).length + 1 > MAX_SPOTS) return null;
  const sl = panelFor(garment, size)?.[pos.side];
  if (!sl || !(pos.side === "left" || pos.side === "right")) return null;
  const area = areaBoxCm(pos, size, garment);
  if (!area?.w || !area?.h) return null;
  let h = (place.bottom - place.top) * sl.len;
  let w = h * shape;
  const wide = place.width ? place.width * sl.w * 1.3 : sl.w;
  if (w > Math.min(wide, sl.w)) {
    w = Math.min(wide, sl.w);
    h = w / shape;
  }
  const top = place.top * sl.len + ((place.bottom - place.top) * sl.len - h) / 2;
  const put = { ...el, aiLayout: piece, x: ((area.w - w) / 2 / area.w) * 100, y: ((top - area.down) / area.h) * 100, width: (w / area.w) * 100, height: (h / area.h) * 100 };
  const next = elementToSpot([...els, put], put.id, { positions, garment, size, maxPrint, free: true });
  const now = next.find((e) => e.id === put.id);
  if (!now || !isSpotKey(now.position)) return null;
  return { elements: next, key: now.position, label: now.spot?.label || now.position };
}
