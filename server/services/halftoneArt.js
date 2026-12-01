// services/halftoneArt.js — the "Halftone" style (1 Dec 2026): a customer types "halftone" in the Assistant and gets
// a real halftone design, like a screen print or an old comic: the shading is made of round ink dots and the tee shows
// between them.
//
// How: the picture AI draws the design with smooth shading (it is told NOT to draw dots — AI dots come out uneven, too
// fine to print, or only in some places), and this file turns the shading into even dots, the same way every time.
//   - "ink" of a pixel = how far it is from the tee: on a dark tee the light parts carry ink, on a light tee the dark
//     parts do (the tee's own colour shows through — no ink is printed where the design is the tee's colour).
//   - almost no ink → clear; almost full ink → solid; everything in between → a dot whose size follows the ink.
//   - the dots sit on a 45° screen (two dots per tile), about 150 across the picture: big enough to see and to print.
//   - thin parts (outlines, letters, fine strands) are never dotted: they stay solid or clear, so they stay clean.
// The colours: kept from the drawing ("colour" mode: strong colours stay solid, a colour shaded towards the tee becomes
// dots of that colour at full strength), or one ink colour ("one" mode — "one colour", "black and white"…; the colour
// named, else light ink on a dark tee and black on a light tee).
// Every pixel comes out fully solid or fully clear, so the print files print it exactly (no soft parts left).
import sharp from "sharp";

export const HALFTONE_STYLE = "Halftone";
// the customer asks for it in their own words ("halftone", "half-tone", "half tone")
export const HALFTONE_WORDS = /\bhalf[\s-]?tones?\b/i;
// "no halftone", "without the half-tone dots", "remove the halftone": the customer wants it gone
const NO_HALFTONE = /\b(no|without|not|remove|drop|take\s+(off|away|out))\s+(the\s+|any\s+)?half[\s-]?tones?\b/i;
/** true: the words ask for halftone; false: they ask for it to go; null: they don't say */
export function wantsHalftone(words = "") {
  const w = String(words);
  if (NO_HALFTONE.test(w)) return false;
  return HALFTONE_WORDS.test(w) ? true : null;
}
// the customer's words for the picture AI, without "halftone" in them (the AI draws dots when it reads the word —
// uneven ones; the even dots are made afterwards) — e.g. "a lion in halftone style" → "a lion"
export function withoutHalftoneWords(words = "") {
  const w = String(words);
  const out = w
    .replace(/\b(in\s+(a\s+)?|as\s+(a\s+)?|with\s+(a\s+)?)?half[\s-]?tones?(\s+(style|design|art|artwork|effect|look|print|dots?|pattern|shading))?\b/gi, " ")
    // (1 Dec 2026, first real run: the Assistant wrote "rendered in classic halftone screen-print dot shading") — any
    // talk of dots goes too: "dot shading", "screen-print dots", "Ben-Day dots", "dotted"
    .replace(/\b((rendered|drawn|shaded)\s+)?(in|with)\s+(classic\s+|bold\s+|big\s+|fine\s+|small\s+)*((screen[\s-]?print|ben[\s-]?day|comic)\s+dots?(\s+(shading|pattern|texture|effect|style))?|dot(ted)?\s+(shading|pattern|texture|effect|style))\b/gi, " ")
    .replace(/\b((screen[\s-]?print|ben[\s-]?day|comic)\s+dots?(\s+(shading|pattern|texture|effect|style))?|(?<!polka[\s-])dot(ted)?\s+(shading|pattern|texture|effect|style))\b/gi, " ")
    .replace(/\b(rendered|drawn|shaded)\s+(in\s+)?(classic\s+)?([,.]|$)/gi, "$4")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/([,.])(\s*[,.])+/g, "$1")
    .replace(/^[\s,.:;-]+|[\s,:;-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return out.length >= 3 ? out : w;
}
// added to a change / a concept piece / a matching piece of a halftone design, so the AI keeps the shading smooth
export const HALFTONE_SMOOTH =
  "Keep the shading SMOOTH with strong contrast: no dots, no halftone pattern, no grain or texture (the halftone dots are added afterwards).";

// the customer's own words → how the dots look
const ONE_COLOUR = /\b(one|single|1)[ -]?colou?r\b|\bmono(chrome|tone)?\b|\bblack (and|&) white\b|\bb ?& ?w\b|\bduo.?tone\b/i;
const BIG = /\b(big|large|bold|chunky|huge|coarse)\s+(halftone\s+)?dots?\b/i;
const FINE = /\b(fine|small|tiny|subtle)\s+(halftone\s+)?dots?\b/i;
const INKS = [
  ["white", [250, 250, 247]],
  ["cream", [242, 233, 210]],
  ["gold", [212, 175, 55]],
  ["yellow", [250, 210, 40]],
  ["orange", [245, 130, 32]],
  ["red", [214, 40, 40]],
  ["pink", [240, 110, 160]],
  ["blue", [40, 90, 200]],
  ["green", [40, 150, 80]],
  ["silver", [192, 192, 192]],
  ["grey", [128, 128, 128]],
  ["black", [17, 17, 17]],
];
/** @returns {{ mode: "colour"|"one", scale: number, ink: number[]|null }} */
export function halftoneOptions(words = "") {
  const w = String(words);
  const one = ONE_COLOUR.test(w);
  let ink = null;
  if (one) {
    // the first ink colour named ("in gold", "white halftone"), ignoring "black and white" itself
    const named = w.replace(/\bblack (and|&) white\b/gi, " ").toLowerCase();
    ink = INKS.find(([n]) => new RegExp(`\\b${n}\\b`).test(named))?.[1] || null;
  }
  return { mode: one ? "one" : "colour", scale: BIG.test(w) ? 1.6 : FINE.test(w) ? 0.65 : 1, ink };
}

// what the picture AI is told when the style is Halftone (aiImageService's AI_STYLES / PHOTO_STYLES use these)
export const HALFTONE_DRAWING =
  "bold screen-print poster illustration made for a halftone print: dramatic light and shadow, big smooth tonal gradients in the shading that fade into the t-shirt's colour, high contrast, a strong clear silhouette and a limited palette of 2–3 flat ink colours. Draw the shading SMOOTH: no dots, no halftone pattern, no grain or texture (the halftone dots are added afterwards)";
export const HALFTONE_PHOTO =
  "a high-contrast screen-print portrait with dramatic light and shadow and big smooth tonal shading that fades into the t-shirt's colour, a limited palette of 2–3 flat colours, keeping the subject recognisable. Draw the shading SMOOTH: no dots, no halftone pattern, no grain or texture (the halftone dots are added afterwards)";

const LO = 0.1; // ink up to here: clear (the tee)
const HI = 0.88; // ink from here: solid
const thresholdsFor = (T) => {
  const spots = [];
  for (let y = 0; y < T; y++) {
    for (let x = 0; x < T; x++) {
      const a = (2 * Math.PI * (x + 0.5 + y + 0.5)) / T;
      const b = (2 * Math.PI * (x - y)) / T;
      spots.push({ p: y * T + x, spot: Math.cos(a) + Math.cos(b) });
    }
  }
  spots.sort((m, n) => n.spot - m.spot || m.p - n.p);
  const out = new Float32Array(T * T);
  spots.forEach((s, rank) => (out[s.p] = (rank + 0.5) / spots.length));
  return out;
};

// sRGB 0..255 → perceived lightness 0..1 (CIE L*), and how colourful (0..1)
const lin = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const LIN = Float32Array.from({ length: 256 }, (_, c) => lin(c));
const lightness = (r, g, b) => {
  const y = 0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b];
  return y > 216 / 24389 ? (116 * Math.cbrt(y) - 16) / 100 : (y * 24389) / 27 / 100;
};

/**
 * Take the magenta background back out of a soft glow (1 Dec 2026). The AI draws on a magenta (#FF00FF) background,
 * and a glow that fades out is painted as a fade INTO magenta: green → dusty grey-mauve → pink, over up to ~200 px on
 * a 4K picture. The cut-out clears only the plain magenta, so the fade stays as solid pink-tinted pixels, and the dots
 * made them a ring of pink dots round the glow. Each such pixel is a mix of the key and a true colour c:
 * pixel = t·magenta + (1−t)·c. The magenta is taken out (the pixel gets c's colour back) and its see-through becomes
 * 1−t, so the glow fades to the tee instead of to pink.
 *
 * c is read from the picture itself, never guessed: a fade is a run of pixels that gets pinker step by step, each one
 * sitting between the colour the run began with and the key. The runs are followed from the least pink pixels to the
 * pinkest (not from the cut edge inwards: a glow is often a band with tee on both sides, its full colour next to the
 * artwork). So c is the colour where the run towards magenta begins. A pixel joins a run only by a small step: a fade
 * is gradual, the edge between two colours of the artwork is a jump (a grey part beside a green one is, in numbers,
 * "green + 50% magenta" too). And a run counts only when it ends in clearly pink pixels (the AI is told never to use
 * magenta, pink or purple in a design — BACKGROUND_RULE — so those are background). A flat colour, a grey, skin, a
 * shading that does not head for magenta: no run, not touched.
 * (First try, kept as a warning: guessing c as "the pixel pushed as far from magenta as a colour goes" was right for a
 * neon glow but turned the orange and beige edges of other designs green: any colour is a mix of magenta and
 * something more extreme.)
 *
 * The runs are found on a small copy (long side ~1600 px: a fade is wide and soft; at full size the search took 8 s
 * and ~270 MB on a 4K picture) and the full-size pixels are then un-mixed one by one, each against its run's colour
 * and only when it does sit between that colour and the key. Changes `data` (RGBA) in place.
 * @returns {number} how many pixels were changed
 */
export function unmixKeyFringe(data, W, H) {
  const K = [255, 0, 255];
  const STRONG = 48; // this much more red AND blue than green: clearly pink
  const FLOOR = 0.05; // a share of the key under this is the grain of a flat colour, not a fade

  // nothing pink in the picture: nothing to do
  let pink = 0;
  for (let i = 0; i < W * H * 4 && pink < 20; i += 4) if (data[i + 3] > 0 && Math.min(data[i], data[i + 2]) - data[i + 1] >= STRONG) pink++;
  if (pink < 20) return 0;

  // the small copy: each cell the average of its solid pixels (a clear pixel's colour is anything)
  const f = Math.max(1, Math.ceil(Math.max(W, H) / 1600));
  const w = Math.ceil(W / f);
  const h = Math.ceil(H / f);
  const n = w * h;
  const sum = new Float64Array(n * 4);
  const cells = new Uint16Array(n);
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / f) * w;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const k = row + Math.floor(x / f);
      const a = data[i + 3];
      cells[k]++;
      if (!a) continue;
      sum[k * 4] += data[i] * a;
      sum[k * 4 + 1] += data[i + 1] * a;
      sum[k * 4 + 2] += data[i + 2] * a;
      sum[k * 4 + 3] += a;
    }
  }
  const px = new Uint8Array(n * 4);
  for (let k = 0; k < n; k++) {
    const a = sum[k * 4 + 3];
    if (a / cells[k] <= 8) continue; // a clear cell
    px[k * 4] = Math.round(sum[k * 4] / a);
    px[k * 4 + 1] = Math.round(sum[k * 4 + 1] / a);
    px[k * 4 + 2] = Math.round(sum[k * 4 + 2] / a);
    px[k * 4 + 3] = Math.round(a / cells[k]);
  }

  const each4 = (p, g) => {
    const x = p % w;
    if (x > 0) g(p - 1);
    if (x < w - 1) g(p + 1);
    if (p >= w) g(p - w);
    if (p < n - w) g(p + w);
  };
  const tintOf = (i) => Math.min(px[i], px[i + 2]) - px[i + 1];

  // how far each cell is from the clear background (up to REACH), and the cells in that order
  // how far in from the clear background a fade can go: an eighth of the picture (deeper cells are their own colour;
  // at a twentieth a wide glow on a small picture was measured against a colour half-way down its fade)
  const REACH = Math.max(8, Math.round(Math.max(w, h) / 8));
  const dist = new Int16Array(n).fill(-1);
  const order = new Int32Array(n);
  let filled = 0;
  for (let p = 0; p < n; p++) if (px[p * 4 + 3] === 0) dist[p] = 0;
  for (let p = 0; p < n; p++) {
    if (dist[p] !== 0) continue;
    each4(p, (q) => { if (dist[q] < 0) { dist[q] = 1; order[filled++] = q; } });
  }
  if (!filled) return 0;
  for (let d = 1, from = 0; d < REACH && from < filled; d++) {
    const to = filled;
    for (let k = from; k < to; k++) each4(order[k], (q) => { if (dist[q] < 0) { dist[q] = d + 1; order[filled++] = q; } });
    from = to;
  }

  // where each cell's run started (its c) and the key's share in it (0..1)
  const start = new Int32Array(n).fill(-1); // -1: the cell itself
  const share = new Float32Array(n);
  // a colour (r, g, b) as a mix of c and the key: the key's share, or -1 when it does not sit between them
  const mixOf = (r, g, b, c0, c1, c2) => {
    const k0 = K[0] - c0, k1 = K[1] - c1, k2 = K[2] - c2;
    const len = k0 * k0 + k1 * k1 + k2 * k2;
    if (len < 900) return -1; // c is the key's own colour: nothing to tell apart
    const t = Math.min(1, Math.max(0, ((r - c0) * k0 + (g - c1) * k1 + (b - c2) * k2) / len));
    const miss = Math.max(Math.abs(r - (c0 + t * k0)), Math.abs(g - (c1 + t * k1)), Math.abs(b - (c2 + t * k2)));
    return miss <= 24 ? t : -1;
  };
  const against = (i, j) => mixOf(px[i], px[i + 1], px[i + 2], px[j], px[j + 1], px[j + 2]);
  // the cells by how pink they are (red + blue − 2 × green: it only grows along a fade into the key), least first
  const pinkness = (p) => px[p * 4] + px[p * 4 + 2] - 2 * px[p * 4 + 1] + 510; // 0..1020
  const upTo = new Int32Array(1022);
  for (let k = 0; k < filled; k++) upTo[pinkness(order[k]) + 1]++;
  for (let m = 1; m < 1022; m++) upTo[m] += upTo[m - 1];
  const byPink = new Int32Array(filled);
  for (let k = 0; k < filled; k++) byPink[upTo[pinkness(order[k])]++] = order[k];
  // the most the key's share may grow from one cell to the next: a fade 16 px wide or wider at full size
  const STEP = Math.min(0.2, 0.06 * f);
  // the cells along the cut edge hold the cut-out's cleaned edge (6 px deep — RINGS in cutoutService.js — a dull
  // red-brown, the average of what lay inside): no run starts from one of those (one did, and the fade's last 2 px
  // were then measured against that brown and stayed pink)
  const EDGE = Math.ceil(6 / f) + 1;
  const onEdge = (s) => dist[s] > 0 && dist[s] <= EDGE;
  const seen = new Uint8Array(n);
  for (let k = 0; k < filled; k++) {
    const p = byPink[k];
    let best = -1;
    let bestStart = -1;
    each4(p, (q) => {
      if (px[q * 4 + 3] === 0 || (!seen[q] && dist[q] !== -1)) return; // (-1: deep inside, its own colour)
      const s = start[q] >= 0 ? start[q] : q;
      if (onEdge(s)) return;
      const t = against(p * 4, s * 4);
      if (t < 0 || t > share[q] + STEP || t <= best) return;
      best = t;
      bestStart = s;
    });
    if (best >= 0) {
      start[p] = bestStart;
      share[p] = best;
    }
    seen[p] = 1;
  }
  // the picture's own grain and faint ripples (every ~16 px on the real picture) leave pixels a touch less pink than
  // their neighbours on both sides: each began a run of its own in the middle of a fade, and the pixels outside it
  // were measured against that dusty colour. So every cell looks again and moves to a neighbour's run when that
  // explains clearly more of it (a longer run), over and back across the picture until hardly anything moves.
  const improve = (p) => {
    if (dist[p] <= 0) return 0;
    let moved = 0;
    each4(p, (q) => {
      if (px[q * 4 + 3] === 0) return;
      const s = start[q] >= 0 ? start[q] : q;
      if (s === start[p] || s === p || onEdge(s)) return;
      const t = against(p * 4, s * 4);
      if (t < 0 || t > share[q] + STEP || t <= share[p] + 0.03) return;
      start[p] = s;
      share[p] = t;
      moved = 1;
    });
    return moved;
  };
  for (let pass = 0; pass < 8; pass++) {
    let moved = 0;
    if (pass % 2 === 0) for (let p = 0; p < n; p++) moved += improve(p);
    else for (let p = n - 1; p >= 0; p--) moved += improve(p);
    if (moved < filled / 2000) break;
  }

  // a run counts when it reaches clearly pink cells: from those, back in through everything with a real share
  // (tried and dropped: "or it reaches the cut edge a quarter key or more", for a pale yellow glow that fades
  // through peach — it hardly helped the real glow and changed 260,000 pixels of a plain mountains design)
  const fade = new Uint8Array(n); // 1: in a fade; 2, 3: beside one (its full-size pixels are tried against that run too)
  let wave = [];
  for (let k = 0; k < filled; k++) {
    const p = order[k];
    if (share[p] >= 0.15 && tintOf(p * 4) >= STRONG) { fade[p] = 1; wave.push(p); }
  }
  if (!wave.length) return 0;
  while (wave.length) {
    const next = [];
    for (const p of wave) each4(p, (q) => { if (!fade[q] && share[q] >= FLOOR) { fade[q] = 1; next.push(q); } });
    wave = next;
  }
  // the cells along the cut edge take the run of the cell just inside them, from the inside out (their own colour is
  // part cleaned edge, so they are no part of a run by themselves)
  for (let k = filled - 1; k >= 0; k--) {
    const p = order[k];
    if (dist[p] > EDGE) continue;
    let from = -1;
    each4(p, (q) => { if (dist[q] > dist[p] && fade[q] === 1 && (from < 0 || share[q] > share[from])) from = q; });
    if (from < 0 || (fade[p] === 1 && share[p] >= share[from])) continue;
    fade[p] = 1;
    start[p] = start[from] >= 0 ? start[from] : from;
    share[p] = share[from];
  }
  // (and two cells further out, for pixels of a fade in a cell that is mostly something else)
  for (const ring of [2, 3]) {
    for (let k = 0; k < filled; k++) {
      const p = order[k];
      if (fade[p]) continue;
      each4(p, (q) => {
        if (fade[p] || fade[q] !== ring - 1) return;
        fade[p] = ring;
        start[p] = start[q] >= 0 ? start[q] : q;
        share[p] = share[q];
      });
    }
  }

  // the full-size pixels
  let fixed = 0;
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / f) * w;
    for (let x = 0; x < W; x++) {
      const k = row + Math.floor(x / f);
      if (!fade[k]) continue;
      const i = (y * W + x) * 4;
      if (data[i + 3] === 0) continue;
      const s = (start[k] >= 0 ? start[k] : k) * 4;
      const own = mixOf(data[i], data[i + 1], data[i + 2], px[s], px[s + 1], px[s + 2]);
      if (own < 0) {
        // the cut-out's own cleaned edge (its outer rings took the average colour from inside, so a fade's edge
        // there is a dull pink-brown that no longer sits between a colour and the key: salmon slivers on the outer
        // dots). Such a pixel takes the run's colour and its cell's see-through. Only a dull red-brown of middle
        // lightness, as that average is (115,88,88 on the real picture): a white, grey, black or coloured part next
        // to the glow stays as it is (a looser rule put green ticks on the white fur beside the glow).
        const top = Math.max(data[i], data[i + 1], data[i + 2]);
        const low = Math.min(data[i], data[i + 1], data[i + 2]);
        if (dist[k] > EDGE || top < 60 || top > 170 || top - low > 60 || data[i] - data[i + 1] <= 10 || data[i] < data[i + 2]) continue;
        data[i] = px[s];
        data[i + 1] = px[s + 1];
        data[i + 2] = px[s + 2];
        data[i + 3] = Math.min(data[i + 3], Math.round(255 * (1 - share[k] * Math.min(1, Math.max(0, (share[k] - 0.1) / 0.2)))));
        fixed++;
        continue;
      }
      // under the floor nothing is taken out, then more and more of the share, all of it from floor + 10%: the grain
      // of a flat colour is "a few % pinker than its purest pixel" all over, and taking that out flattened and
      // shifted whole parts of other designs (an orange word, a beige tee)
      const t = own * Math.min(1, (own - FLOOR) / 0.1);
      if (t < 0.01) continue;
      const keep = 1 - t;
      if (keep < 0.02) {
        data[i + 3] = 0;
      } else {
        for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, Math.max(0, Math.round((data[i + c] - t * K[c]) / keep)));
        // a pink speck in a white part comes out a touch off white (it was not exactly between white and the key):
        // a light, nearly neutral result is made plain neutral
        const top = Math.max(data[i], data[i + 1], data[i + 2]);
        if (t >= 0.1 && top >= 210 && top - Math.min(data[i], data[i + 1], data[i + 2]) <= 45) data[i] = data[i + 1] = data[i + 2] = top;
        // a faint spill (a white part a touch pink) only loses its tint: the part stays solid (taking its
        // see-through too turned a white jaw into dots); a real fade (a share from 10% to 30% and on) fades out
        data[i + 3] = Math.round(data[i + 3] * (1 - t * Math.min(1, Math.max(0, (t - 0.1) / 0.2))));
      }
      fixed++;
    }
  }
  return fixed;
}

/**
 * Turn a cut-out design (PNG with a clear background) into a halftone design.
 * @param {Buffer} buffer      the design (any picture sharp reads)
 * @param {object} o
 * @param {boolean} o.teeIsDark  dark tee: the light parts carry ink; light tee: the dark parts do
 * @param {string} [o.words]     the customer's words (one colour? big or fine dots? which ink?)
 * @returns {Promise<{ buffer: Buffer, mime: string, width: number, height: number, cut: boolean, dots: number }>}
 */
export async function halftoneDesign(buffer, { teeIsDark = false, words = "" } = {}) {
  const { mode, scale, ink: named } = halftoneOptions(words);
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const n = W * H;
  unmixKeyFringe(data, W, H); // a glow's fade into the magenta background: back to its own colour, see-through
  // the tile: two dots per tile on a 45° screen, ~150 dots across the longer side (an even number of pixels)
  const T = Math.max(8, Math.min(96, 2 * Math.round(((Math.max(W, H) / 106) * scale) / 2)));
  const TH = thresholdsFor(T);
  const WIDE = Math.max(6, Math.round(T * 0.6)); // a part in the dot range narrower than this is a line, not shading

  // ink per pixel, 0..1 (0 = the tee shows)
  const ink = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const a = data[i + 3] / 255;
    if (a === 0) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // colour: the TONE decides the dots, as in a halftone print — on a dark tee the light parts (cream, white) print
    // solid and the mid-tones (an orange, a red, any shading) become dots of their colour; on a light tee the dark
    // parts print solid and the lighter ones become dots (a strong light colour, a yellow, still gets enough dots to
    // show). one colour: plain lightness, like a black-and-white photo.
    // (1 Dec 2026, first real run: "colour strength" kept a flat-coloured AI tiger almost all solid — no dot look)
    let v;
    if (mode === "colour") {
      const L = lightness(r, g, b);
      v = teeIsDark ? L : Math.max(1 - L, ((Math.max(r, g, b) - Math.min(r, g, b)) / 255) * 0.55);
    } else {
      const L = lightness(r, g, b);
      v = teeIsDark ? L : 1 - L;
    }
    ink[p] = Math.min(1, Math.max(0, (v - LO) / (HI - LO))) * a;
  }

  // the dot range: pixels that are neither clear nor solid; runs narrower than WIDE across or down are lines
  const MID = 1;
  const ACROSS = 2;
  const DOWN = 4;
  const mid = new Uint8Array(n);
  for (let p = 0; p < n; p++) if (ink[p] > 0 && ink[p] < 1) mid[p] = MID;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; ) {
      if (!mid[row + x]) {
        x++;
        continue;
      }
      let end = x;
      while (end < W && mid[row + end]) end++;
      if (end - x >= WIDE) for (let k = x; k < end; k++) mid[row + k] |= ACROSS;
      x = end;
    }
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; ) {
      if (!mid[y * W + x]) {
        y++;
        continue;
      }
      let end = y;
      while (end < H && mid[end * W + x]) end++;
      if (end - y >= WIDE) for (let k = y; k < end; k++) mid[k * W + x] |= DOWN;
      y = end;
    }
  }

  const one = named || (teeIsDark ? [250, 250, 247] : [17, 17, 17]);
  const out = Buffer.alloc(n * 4);
  let dots = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const v = ink[p];
      let on;
      if (v <= 0) on = false;
      else if (v >= 1) on = true;
      else if (mid[p] & ACROSS && mid[p] & DOWN) {
        on = v > TH[(y % T) * T + (x % T)];
        dots++;
      } else on = v >= 0.5; // a line: kept clean
      if (!on) continue;
      const i = p * 4;
      if (mode === "one") {
        out[i] = one[0];
        out[i + 1] = one[1];
        out[i + 2] = one[2];
      } else if (v < 1 && v > 0) {
        // a dot is printed in the colour's full strength (shading = fewer dots, not a muddier ink)
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        if (teeIsDark) {
          const top = Math.max(r, g, b, 1);
          out[i] = Math.round((r / top) * 255);
          out[i + 1] = Math.round((g / top) * 255);
          out[i + 2] = Math.round((b / top) * 255);
        } else {
          const low = Math.min(r, g, b, 254);
          out[i] = Math.round(((r - low) / (255 - low)) * 255);
          out[i + 1] = Math.round(((g - low) / (255 - low)) * 255);
          out[i + 2] = Math.round(((b - low) / (255 - low)) * 255);
        }
      } else {
        out[i] = data[i];
        out[i + 1] = data[i + 1];
        out[i + 2] = data[i + 2];
      }
      out[i + 3] = 255;
    }
  }
  const png = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
  return { buffer: png, mime: "image/png", width: W, height: H, cut: true, dots };
}
