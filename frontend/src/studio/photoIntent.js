// studio/photoIntent.js — what a customer wants made from a photo they sent in the chat, read from their own words.
// Free (no AI): used when the text AI can't read the photo (switched off, out of credit), and as a second opinion.
//   copy      only the print on a garment / object, recreated flat ("I want only this design", "same design")
//   photo     the photo itself, printed (usually without its background) ("print my photo", "as it is")
//   art       the photo redrawn in a style ("my dog as a cartoon")
//   inspired  a new design that takes the look from the photo ("something like this but with a tiger")
//   add       "add this to my tee": made print-ready (the photo, or the copied design if it is a printed garment)
// Returns { job, style, areaKey, change, subject, cutOut } — or null when the words don't say.
// Every job goes to the plan card first: nothing is made until the customer taps Make it.

const ART = [
  // (1 Dec 2026) first: "a halftone cartoon of me" is a Halftone one
  ["Halftone", /\bhalf[\s-]?tones?\b/],
  ["Cartoon", /\b(cartoon\w*|anime|comic|caricature)\b/],
  ["Sketch", /\b(sketch\w*|pencil|drawing of|line drawing)\b/],
  ["Sticker", /\bstickers?\b/],
  ["Watercolour", /\b(water.?colou?r|painting|painted)\b/],
  ["Pop art", /\bpop.?art\b/],
];
const escapeRe = (x) => x.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");

// words that make the photo a reference for a new design, and words that ask for that exact design
const REFERENCE = /\b(like (this|that|it|the (photo|picture|pic|image|one))|similar|something like|in (this|that|the same) (style|vibe|theme|look)|same (style|vibe|theme|feel|look|mood|concept)|based on (this|that|it)|inspired( by)?|inspiration|(as|for) (a |my )?ref(erence)?|reference|ref (image|pic|photo))\b/;
const EXACT = /\b(exact(ly)?|same (design|print|one|thing|logo|graphic|picture)|copy|replicate|recreate|identical|only (the |this )?(design|print|logo)|just (the |this )?(design|print|logo))\b/;
// "print it like it is" / "as it is": the photo itself, not a reference
const AS_IT_IS = /\b(as|like) (it|this|that) is\b|\bas is\b/;
// what an inspired design shows when the customer named nothing new: the photo's theme, as new artwork
export const SAME_THEME = "a new, original design on the same theme as the reference picture";

// Every name a customer may use for an area, longest first, each with the pattern that finds it: its label (and for
// the shorts' areas also without "Shorts –"), and the other names it is known by when the area carries them (`aka`,
// server/data/printPositions.js: "nape", "back of the neck", "bottom left" — free placement phase 1, 14 Nov 2026).
// A one-word other name ("belly", "pocket") counts only after "on / at / in …": "a cat with a big belly" names no place.
const AKA_BEFORE = String.raw`\b(?:on|at|to|onto|near|in|across|over|under|below|above) (?:the |my |your )?`;
const namesOf = (areas) =>
  areas
    .flatMap((a) => [
      ...[a.label, a.label.replace(/^shorts\s*[–-]\s*/i, "")].map((n) => ({ a, n: n.toLowerCase(), re: String.raw`\b${escapeRe(n.toLowerCase())}\b` })),
      ...(a.aka || []).map((n) => ({ a, n, re: n.includes(" ") ? String.raw`\b${escapeRe(n)}\b` : String.raw`${AKA_BEFORE}${escapeRe(n)}\b` })),
    ])
    .sort((x, y) => y.n.length - x.n.length);

// The print area named in the words ("on the back", "left chest", "at the back of the neck") — the longest name wins
// ("vertical front" over "front"); "the front" / "the back" is that side's main free area. null when none is named.
export function areaFromWords(text, areas = []) {
  const low = String(text || "").toLowerCase();
  const named = namesOf(areas).find(({ re }) => new RegExp(re).test(low));
  if (named) return named.a.key;
  const side = /\b(on|at|for|to) (the |my )?back\b/.test(low) ? "back" : /\b(on|at|for|to) (the |my )?front\b/.test(low) ? "front" : null;
  return side ? areas.find((a) => a.side === side && a.main && a.free)?.key || areas.find((a) => a.side === side && a.free)?.key || null : null;
}

// Every print area named, in the order written ("on the full back and the left chest" → both). "front" / "back"
// count only when no area of that side is named by its full name.
export function areasFromWords(text, areas = []) {
  let rest = String(text || "").toLowerCase();
  const found = [];
  for (const { a, re } of namesOf(areas)) {
    const m = new RegExp(re).exec(rest);
    if (!m) continue;
    if (!found.some((f) => f.key === a.key)) found.push({ key: a.key, side: a.side, at: m.index });
    // (blanked out, so "front" inside "vertical front" — or "back" inside "back of the neck" — isn't counted again)
    rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
  }
  for (const side of ["front", "back"]) {
    const m = new RegExp(String.raw`\b(on|at|for|to|and) (the |my )?${side}\b`).exec(rest);
    if (m && !found.some((f) => f.side === side)) {
      const key = areas.find((a) => a.side === side && a.main && a.free)?.key || areas.find((a) => a.side === side && a.free)?.key;
      if (key) found.push({ key, side, at: m.index });
    }
  }
  return found.sort((x, y) => x.at - y.at).map((f) => f.key);
}

export function photoJobFrom(text, { areas = [], photoStyles = [] } = {}) {
  const t = String(text || "").trim();
  const low = t.toLowerCase();
  if (low.length < 2) return null;
  // every area named ("full back and left chest" → both): the same photo goes on each
  const areaKeys = areasFromWords(t, areas);
  const areaKey = areaKeys[0] || null;
  // "add this to my tee on the front", "put it on the back": made print-ready for that area (the plan card shows it
  // ready to go; the customer still taps Make it)
  const addIt = /\b(add|put|place|stick|apply|print)\b.{0,40}\b(on|to|onto|in|at)\b.{0,20}\b(my |the |our )?(tee|t-?shirts?|shirt|top|front|back|chest|sleeves?|it)\b/.test(low) || /^(add|put|place|stick)\s+(this|it|that)\b/.test(low);
  const base = { areaKey, areaKeys, style: null, change: null, subject: null, cutOut: true };

  // a new design that only borrows the look: "like this but with a tiger", "inspired by this"
  const like = /\b(like this|similar to this|something like|inspired by|in (the )?same style|same style as)\b/.test(low);
  const but = /\b(?:but|with|having|showing)\s+(?:a |an |the )?(.{3,})$/i.exec(t);
  if (like && but && !/\b(same|this) (design|print)\b/.test(low)) return { ...base, job: "inspired", subject: but[1].replace(/^with\s+(a |an |the )?/i, "").replace(/\s+(on|at|for) (the )?(front|back|[a-z ]+chest|sleeves?)\b.*$/i, "").trim() };

  // the photo redrawn as art
  const art = ART.find(([name, re]) => photoStyles.includes(name) && re.test(low));
  if (art) return { ...base, job: "art", style: art[0] };

  // the photo as a reference, nothing new named: "make a design like this", "something similar", "in this style",
  // "use this as reference" — a NEW design on the same theme, not a copy (23 Oct 2026: these came back as the same
  // design). Only clear words ("same design", "exactly", "copy this") make a copy.
  if (REFERENCE.test(low) && !EXACT.test(low) && !AS_IT_IS.test(low)) return { ...base, job: "inspired", subject: SAME_THEME };

  // only the print, copied ("only the design", "same design", "copy this", "the print on this tee")
  const copy = /\b(only|just) (the |this )?(design|print|logo|graphic|art(work)?|picture on it)\b|\b(same|this|that|the) (design|print|graphic|logo)\b|\bcopy\b|\bextract\b|\b(exact(ly)?|identical|replicate|recreate)\b|\b(design|print|logo) (from|on|of) (this|it|the (t-?shirt|tee|hoodie|shirt|cap|poster))\b/.test(low);
  if (copy) {
    // what to change while copying: "… but with KINGS XI", "… change the name to RAJ", "… instead of LIONS"
    const ch = /\b(?:but|except|and)\s+((?:change|replace|make|put|with|use|write)\b.{2,})$/i.exec(t) || /\b((?:change|replace)\b.{2,})$/i.exec(t) || /\b(with\s+(?:the )?(?:name|text|word|number)s?\b.{2,})$/i.exec(t) || /(\S+(?:\s+\S+){0,4}\s+instead of\s+.{2,})$/i.exec(t);
    return { ...base, job: "copy", change: ch ? ch[1].trim().slice(0, 200) : null };
  }

  // the photo itself
  const asPhoto = /\b(as it is|as is|print (this|my|the|our) (photo|picture|pic|image|selfie)|(my|this|our|the) (photo|picture|pic|selfie)\b|remove (the )?background|without (the |its )?background|cut ?out|(photo|picture|pic|selfie)s?)\b/.test(low);
  if (asPhoto) return { ...base, job: "photo", cutOut: !/\bas (it )?is\b|\bwith (the |its )?background\b|\bkeep (the )?background\b/.test(low) };
  // "add this to my tee": made print-ready — the photo itself, unless the photo reading sees a printed garment (then
  // its design is copied). Without the photo reading it is the photo, and the card offers "Copy just the design".
  if (addIt) return { ...base, job: "add" };
  // ("print this" alone could mean the photo or the design on it: asked, not guessed)
  return null;
}
