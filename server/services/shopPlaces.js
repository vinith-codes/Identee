// services/shopPlaces.js — the AI suggests where a shop tee's design prints (4 Dec 2026)
//
// The owner: "if we upload the designs the AI itself should suggest what are the multiple possible positions the design
// can be kept and from that the admin can select the good t-shirts and make the tees". Admin → Shop your IDENTEE → Add a
// tee: the website first works out, for free, which print places each picture fits (sharp enough, not tiny in a wrongly
// shaped area: frontend studio/shopPlaces.js); the AI (Gemini, one look ≈ ₹0.2) then picks 4–6 different layouts from
// those places, best first, each with a plain reason. The admin sees each on the tee, ticks the good ones and makes them.
import sharp from "sharp";

// every place a shop tee can print (frontend studio/shopTeeBuilder.js FRONT_SPOTS / BACK_SPOTS / SLEEVE_SPOTS)
export const SPOTS = {
  "left-chest": { side: "front", label: "Small logo on the chest (wearer's left)" },
  "right-chest": { side: "front", label: "Small logo on the right chest" },
  "centre-front": { side: "front", label: "Centre of the chest (the usual front print)" },
  "chest-line": { side: "front", label: "A line across the chest (wide and short)" },
  "mid-front": { side: "front", label: "Middle of the front, lower than the chest" },
  "full-front": { side: "front", label: "Big on the front (the whole front)" },
  "vertical-front": { side: "front", label: "Down the middle of the front (tall and thin)" },
  "front-left-vertical": { side: "front", label: "Down the wearer's left side of the front (tall and thin)" },
  "front-right-vertical": { side: "front", label: "Down the wearer's right side of the front (tall and thin)" },
  "lower-left": { side: "front", label: "Bottom left corner of the front, near the hem (small)" },
  "lower-right": { side: "front", label: "Bottom right corner of the front, near the hem (small)" },
  "full-back": { side: "back", label: "Big on the back, just under the collar" },
  nape: { side: "back", label: "Small mark under the collar at the back of the neck" },
  "top-back": { side: "back", label: "Top of the back, across the shoulders" },
  "centre-back": { side: "back", label: "Centre of the back (medium)" },
  "mid-back": { side: "back", label: "Middle of the back, a little lower" },
  "lower-back": { side: "back", label: "Lower back, near the hem" },
  "vertical-back": { side: "back", label: "Down the middle of the back (tall and thin)" },
  "left-sleeve": { side: "sleeve", label: "Left sleeve" },
  "right-sleeve": { side: "sleeve", label: "Right sleeve" },
  "both-sleeves": { side: "sleeve", label: "Both sleeves (the same picture on each arm)" },
};
// the picture boxes of Add a tee
export const BOXES = ["front", "back", "sleeve"];
const BOX_WORDS = { front: "the Front picture box", back: "the Back picture box", sleeve: "the Sleeve picture box" };
export const MAX_LAYOUTS = 6;

const num = (n, max = 999) => {
  const v = Math.round(Number(n) * 10) / 10;
  return Number.isFinite(v) && v > 0 ? Math.min(v, max) : 0;
};
const pair = (a) => (Array.isArray(a) ? [num(a[0], 120), num(a[1], 120)] : [0, 0]);
const words = (s, max) =>
  String(s || "")
    .replace(/[\u0000-\u001f·<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/**
 * The places each picture fits, as the website worked them out: { front: [{ key, areaCm, printCm, dpi }], back, sleeve }.
 * Only known places and picture boxes are kept; the words come from here, not from the page.
 */
export function cleanChoices(raw) {
  const out = {};
  for (const box of BOXES) {
    const list = Array.isArray(raw?.[box]) ? raw[box] : [];
    const seen = new Set();
    const kept = [];
    for (const c of list.slice(0, 40)) {
      const key = String(c?.key || "");
      if (!SPOTS[key] || seen.has(key)) continue;
      seen.add(key);
      kept.push({ key, areaCm: pair(c.areaCm), printCm: pair(c.printCm), dpi: num(c.dpi, 2000) });
    }
    if (kept.length) out[box] = kept;
  }
  return out;
}

const sharpWord = (dpi) => (dpi >= 200 ? "sharp" : dpi >= 150 ? "fine" : "a little soft");

/** What the AI is asked. pictures: [{ box }] in the order the pictures are sent; name: the tee's name (may be ""). */
export function placesPrompt({ name, pictures, choices }) {
  const lines = [
    "You place designs on t-shirts for IDENTEE, an Indian online shop that prints each tee to order (DTF print).",
    `The shop owner uploaded ${pictures.length === 1 ? "this design" : `these ${pictures.length} designs`}${name ? ` for a tee called "${name}"` : ""}. A grey background in a picture means see-through (nothing printed there).`,
    "",
  ];
  pictures.forEach((p, i) => {
    lines.push(`Picture ${i + 1} — id "${p.box}" (${BOX_WORDS[p.box]}). The places it can print (each checked: sharp enough and not tiny):`);
    for (const c of choices[p.box] || [])
      lines.push(`- "${c.key}": ${SPOTS[c.key].label}. Area ${c.areaCm[0]}×${c.areaCm[1]} cm; this picture prints there at about ${c.printCm[0]}×${c.printCm[1]} cm (${sharpWord(c.dpi)}).`);
    lines.push("");
  });
  lines.push(
    `Suggest 4 to ${MAX_LAYOUTS} clearly DIFFERENT layouts a buyer would like, the best first. A layout is one tee: one or more pictures, each on one place, with at most ONE place on the front, ONE on the back and ONE on the sleeves.`,
    "Think about what each picture is (a small logo or badge, a word or name, a wide scene, a tall character, a detailed artwork…) and where such designs look and sell best on a tee:",
    "- small logos and badges: the chest (left chest is the classic), the back of the neck, a sleeve, a bottom corner;",
    "- big detailed art and scenes: big on the back or big on the front;",
    "- words and names: a line across the chest, the top of the back;",
    "- tall thin art: down the middle or down one side;",
    "- streetwear combos: a small mark on the chest AND the same picture big on the back (one picture may be used twice in one layout, on different sides), or a chest mark plus a sleeve.",
    "Only use the places listed for that picture, with its id. Every picture does not have to be in every layout. Don't repeat a layout.",
    "",
    "Answer JSON only:",
    '{"seen": "one short sentence: what the design is", "layouts": [{"title": "2-5 plain words naming the layout", "short": "1-4 words saying WHERE it prints, for the end of the tee\'s name, e.g. Chest Logo, Big Back, Chest + Back, Side Strip", "reason": "one plain sentence, at most 16 words, why it looks good", "places": [{"picture": "front", "spot": "left-chest"}]}]}',
  );
  return lines.join("\n");
}

const sideOf = (key) => SPOTS[key]?.side;
const keyOf = (places) =>
  places
    .map((p) => `${p.picture}:${p.spot}`)
    .sort()
    .join("|");

/**
 * The AI's answer, checked: only listed places for the picture, one per side, no repeats, at most MAX_LAYOUTS.
 * -> [{ title, short, reason, places: [{ picture, spot }] }]
 */
export function cleanLayouts(answer, choices) {
  const list = Array.isArray(answer?.layouts) ? answer.layouts : [];
  const out = [];
  const seen = new Set();
  for (const l of list) {
    const sides = new Set();
    const places = [];
    for (const p of Array.isArray(l?.places) ? l.places : []) {
      const picture = String(p?.picture || "");
      const spot = String(p?.spot || "");
      if (!(choices[picture] || []).some((c) => c.key === spot)) continue;
      const side = sideOf(spot);
      if (sides.has(side)) continue;
      sides.add(side);
      places.push({ picture, spot });
    }
    if (!places.length) continue;
    const key = keyOf(places);
    if (seen.has(key)) continue;
    seen.add(key);
    const title = words(l.title, 40) || places.map((p) => SPOTS[p.spot].label.split(" (")[0]).join(" + ");
    out.push({ title, short: words(l.short, 22) || title.slice(0, 22), reason: words(l.reason, 140), places });
    if (out.length >= MAX_LAYOUTS) break;
  }
  return out;
}

// the order the laptop's stand-in tries places in (no AI: AI_CHAT_PROVIDER=mock)
const MOCK_ORDER = [
  [["full-back"]],
  [["centre-front"]],
  [["left-chest"], ["full-back"]],
  [["chest-line"]],
  [["front-left-vertical", "vertical-front"]],
  [["left-chest"], ["left-sleeve", "both-sleeves"]],
  [["nape"], ["full-front"]],
];
const MOCK_WORDS = { "full-back": "Big Back", "centre-front": "Chest", "left-chest": "Chest Logo", "chest-line": "Chest Line", "front-left-vertical": "Side Strip", "vertical-front": "Down Front", "left-sleeve": "Sleeve", "both-sleeves": "Sleeves", nape: "Neck", "full-front": "Big Front" };
/** The stand-in's layouts, from the first picture's places — for laptop checks without spending on the AI. */
export function mockLayouts(choices) {
  const box = BOXES.find((b) => choices[b]?.length);
  if (!box) return [];
  const has = (k) => choices[box].some((c) => c.key === k);
  const answer = {
    layouts: MOCK_ORDER.map((groups) => {
      const places = groups.map((keys) => keys.find(has)).filter(Boolean).map((spot) => ({ picture: box, spot }));
      const shorts = places.map((p) => MOCK_WORDS[p.spot] || p.spot);
      return { title: `MOCK: ${shorts.join(" + ")}`, short: shorts.join(" + "), reason: "MOCK reason — the stand-in, not the AI.", places };
    }),
  };
  return cleanLayouts(answer, choices);
}

/** A picture made small for the AI to look at (the print file is never touched): a JPEG on grey (see-through = grey). */
export async function lookPicture(buffer) {
  const data = await sharp(buffer, { limitInputPixels: false }).rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#8c8c8c" }).jpeg({ quality: 85 }).toBuffer();
  return { data, mime: "image/jpeg" };
}
