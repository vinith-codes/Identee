// services/aiImageService.js
//
// Talks to the image AI that makes t-shirt designs from a description.
// Provider: Google Gemini "Nano Banana" (chosen 10 Oct 2026, see
// docs/AI_PLAN.md). The key lives in server/.env as IDENTEE_GEMINI_API_KEY
// (GEMINI_API_KEY also works) and is never sent to the browser.
//
//   AI_IMAGE_MODEL      optional, defaults to gemini-nano-banana-2.1
//   AI_IMAGE_PROVIDER   "gemini" (default) or "mock" — mock draws a plain
//                       sample picture without calling anyone, for testing
//                       the whole flow without spending money
import { KEY_BACKGROUND } from "./cutoutService.js";
import { HALFTONE_DRAWING, HALFTONE_PHOTO, HALFTONE_STYLE } from "./halftoneArt.js";
import zlib from "zlib";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const TIMEOUT_MS = 90_000;
// a 4K picture takes about 36–45 s alone and longer when several are drawn at once (customers' designs are 4K since
// 15 Nov 2026): it gets more time before it is given up
const TIMEOUT_4K_MS = 180_000;

const mock = () => process.env.AI_IMAGE_PROVIDER?.trim() === "mock";
// The shop's own key name comes first. (A computer may already have a
// GEMINI_API_KEY in its system settings for other work; that one would
// otherwise win over the project's .env file.)
const apiKey = () => process.env.IDENTEE_GEMINI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || "";
export const aiImageConfigured = () => mock() || Boolean(apiKey());
export const aiImageModel = () => (mock() ? "mock" : process.env.AI_IMAGE_MODEL?.trim() || "gemini-nano-banana-2.1");

// The stand-in picture for AI_IMAGE_PROVIDER=mock: a coloured disc with a
// ring on a plain white (or black) background, as a real PNG.
function mockPng(prompt, N = 512) {
  const dark = /pure black/.test(prompt);
  const hue = [...prompt].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  const rgb = (h) => [0, 120, 240].map((o) => Math.round(127 + 110 * Math.cos(((h + o) * Math.PI) / 180)));
  const [fill, ring, bg] = [rgb(hue), rgb(hue + 150), dark ? [0, 0, 0] : [255, 255, 255]];
  const raw = Buffer.alloc(N * (N * 3 + 1));
  for (let y = 0; y < N; y++) {
    raw[y * (N * 3 + 1)] = 0;
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - N / 2, y - N / 2);
      const c = d < N * 0.293 ? fill : d < N * 0.371 ? ring : bg; // the same disc + ring at any size
      raw.set(c, y * (N * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(N, 0);
  head.writeUInt32BE(N, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// How each style is described to the AI.
export const AI_STYLES = {
  "Bold mascot": "bold sports-mascot illustration with thick clean outlines, flat colours and strong simple shapes",
  "Minimal line art": "minimal single-weight line art with very few lines and plenty of empty space",
  "Retro badge": "vintage round badge emblem with a retro screen-print look and a limited palette",
  Cartoon: "friendly cartoon illustration with clean outlines and flat colours",
  Watercolour: "soft watercolour painting with loose, flowing edges",
  // real-looking pictures (the styles above are all drawings)
  Realistic:
    "photorealistic, true-to-life image that looks like a real high-resolution photograph: real proportions, natural lighting, real materials and textures, sharp fine detail; not a drawing, cartoon or illustration, no outlines",
  "Detailed art":
    "highly detailed, lifelike digital painting like premium streetwear t-shirt art: realistic proportions, dramatic lighting, rich shading and sharp fine detail; not a cartoon, no thick outlines, no flat colours",
  // words as the whole design: a slogan or a quote drawn as lettering (the Assistant picks this by itself
  // when the customer asks for words "as an image", "typography", "a design that says …")
  "Hand lettering":
    "expressive hand-lettered typography where the words are the whole design: brush or marker lettering stacked in short lines, mixing letter sizes and lettering styles (a flowing script with rough bold capitals), a few ink splatters or small flourishes, one or two ink colours, no picture unless the subject asks for one. Spell every word exactly as given and add no other words",
  // (23 Oct 2026: six more looks customers ask for; the Draw card shows the four that suit the idea best, the rest
  // under "More styles")
  Anime: "Japanese anime illustration with crisp clean line art, cel shading, expressive eyes and vivid saturated colours, like a modern anime poster",
  Graffiti: "urban graffiti street-art piece with a spray-paint texture, bold outlines, a few paint drips and splatters and vibrant colours, wild and energetic",
  "Vintage distressed": "vintage 70s–90s screen-print t-shirt graphic with a faded, cracked, distressed ink texture and a limited muted palette, like a well-worn old band tee",
  "Pop art": "pop-art comic illustration with bold black outlines, halftone dots and bright flat primary colours, in the spirit of 1960s pop art",
  Mandala: "intricate Indian mandala and ethnic ornament art: symmetric, finely detailed decorative line patterns and motifs woven into the subject, elegant and traditional",
  "Pixel art": "retro 8-bit pixel art with clearly visible square pixels and a small bright palette, like a classic video-game sprite",
  // (1 Dec 2026) a real halftone print: the AI draws smooth shading, services/halftoneArt.js turns it into even dots
  [HALFTONE_STYLE]: HALFTONE_DRAWING,
};
// the styles without Halftone, for the makers that don't run the dot step (the admin's Studio and collection maker)
export const PLAIN_AI_STYLES = Object.fromEntries(Object.entries(AI_STYLES).filter(([name]) => name !== HALFTONE_STYLE));

// "Photo to art": the styles a customer's own photo can be redrawn in.
export const PHOTO_STYLES = {
  Cartoon: "a clean cartoon illustration with bold outlines and flat colours",
  Sketch: "a hand-drawn pencil sketch with confident lines and light shading",
  Sticker: "a glossy die-cut sticker illustration with a thick white border around the subject",
  Watercolour: "a soft watercolour painting with loose edges",
  "Pop art": "a bold pop-art poster with halftone dots and strong contrasting colours",
  // (20 Oct 2026: three more, and the free "art filters" were taken away)
  Realistic: "a lifelike, highly detailed digital painting that keeps the subject looking real — the same face, features, hair and clothes — with natural light and rich detail, like premium t-shirt art",
  Anime: "a clean anime-style illustration with expressive eyes, crisp line work and soft cel shading, keeping the person recognisable",
  "Line art": "minimal single-weight line art with a few confident clean lines and no shading, keeping the subject recognisable",
  // (1 Dec 2026) halftone: smooth shading from the AI, the dots from services/halftoneArt.js
  [HALFTONE_STYLE]: HALFTONE_PHOTO,
};
export const photoArtPrompt = ({ style, teeColour, teeIsDark, variation, of }) =>
  [
    `Redraw the main subject of this photo as ${PHOTO_STYLES[style] || PHOTO_STYLES.Cartoon}, as artwork to print on a ${teeColour} t-shirt.`,
    "Keep the subject clearly recognisable: same pose, same features, same clothing colours.",
    `Remove the photo's surroundings. ${BACKGROUND_RULE}`,
    "One centred subject that fills most of the picture. Do not draw a t-shirt, a mockup, a frame or a border. No watermark or text.",
    of > 1 ? `This is option ${variation} of ${of}: vary the crop or the line style a little from the other option.` : "",
  ]
    .filter(Boolean)
    .join(" ");

// Fixing a picture that is already on the tee (the customer's upload or an AI design).
// photo = Photo Studio's "Enhance": the customer's photo made print-ready, still a real photograph
export const FIX_KINDS = ["sharpen", "recolour", "photo"];
const PHOTO_ENHANCE =
  "Enhance this photograph so it prints sharp and clean on a t-shirt. It must stay the SAME real photograph: the same people, " +
  "faces, expressions, hair, pose, clothes, objects, colours and composition — do not redraw, restyle, beautify or change anyone. " +
  "Only make it sharper and clearer: remove blur, noise, grain and compression blocks, recover fine detail, and balance the light " +
  "and contrast naturally. Keep any words exactly as they are. Keep the background as it is. No added text, frame, border or watermark.";
export const fixPrompt = ({ kind, teeColour, teeIsDark }) =>
  kind === "photo"
    ? PHOTO_ENHANCE
    : kind === "recolour"
    ? `Recolour this design so it stands out clearly when printed on a ${teeColour} t-shirt. Keep exactly the same drawing, shapes, words and layout; change only the colours (for example dark lines become light on a dark t-shirt). ${BACKGROUND_RULE} Do not add a t-shirt, a frame or a watermark.`
    : `Redraw this exact image as clean, sharp, high-resolution artwork ready for printing. Keep the same design, shapes, colours, words and layout exactly as they are; only remove blur, noise, pixel blocks and jagged edges. Spell any words exactly as in the image. ${BACKGROUND_RULE} Do not add a t-shirt, a frame or a watermark.`;

// Enlarging a picture for printing: more pixels and clean edges, nothing else changed.
// (An image AI redraws what it enlarges, so the wording is all about what must stay the same.)
export const printPrompt = ({ dark, plain, key = false }) =>
  [
    "Task: high-fidelity print upscaling only. Not restoration, not stylisation.",
    "Keep completely unchanged: all colours, tone and contrast; every object, subject, pose and the composition exactly as positioned; all text, lettering, letter spacing and weight exactly as shown; any grain or texture; the picture's shape.",
    "Enhance only: increase resolution and sharpness so fine details and edges are crisp with no pixelation; remove only compression blocks and jagged pixel edges.",
    key ? `The background must stay flat, solid, pure magenta (${KEY_BACKGROUND}) and nothing else.` : plain ? `The background must stay flat pure ${dark ? "black" : "white"} and nothing else.` : "",
    "Strict negatives: no style change, no colour change, no re-lighting, no new objects, no change to faces or subjects, no redrawn or changed text, no cropping, no watermark, no frame, no t-shirt.",
    // (16 Nov 2026) the logo test: a looser wording gave the G logo raised 3D edges, extra islands and new shine
    "Do not redraw or redesign it and do not invent detail: no added bevels, 3D edges, highlights, shine, patterns, map or texture details that are not in the input; nothing removed, simplified, moved or resized. It must look like a higher-resolution scan of the very same artwork.",
  ]
    .filter(Boolean)
    .join(" ");
export const RATIO_VALUES = { "1:1": 1, "4:5": 0.8, "5:4": 1.25, "3:4": 0.75, "4:3": 4 / 3, "2:3": 2 / 3, "3:2": 1.5, "9:16": 9 / 16, "16:9": 16 / 9 };

// Picture shapes the AI offers; the closest to the print area is used.
const RATIOS = { "1:1": 1, "4:5": 0.8, "5:4": 1.25, "3:4": 0.75, "4:3": 4 / 3, "2:3": 2 / 3, "3:2": 1.5, "9:16": 9 / 16, "16:9": 16 / 9 };
export const nearestRatio = (wOverH) => {
  const want = Number(wOverH) > 0 ? Number(wOverH) : 1;
  return Object.entries(RATIOS).sort((a, b) => Math.abs(Math.log(a[1] / want)) - Math.abs(Math.log(b[1] / want)))[0][0];
};

// The plain background is what lets the server cut the design out afterwards (cutoutService.js). Until 8 Nov 2026
// it was white (black for dark tees) — and anything white IN the drawing that touched the outside (a JCB's bucket,
// cab windows, highlights) was cut away with it. Now the AI draws on a "green screen" colour that no t-shirt design
// uses, magenta, and that is what gets cleared; white and black in the drawing stay.
export const BACKGROUND_RULE = `The background must be flat, solid, pure magenta (${KEY_BACKGROUND}) and nothing else: no scenery, no texture, no gradient, no shadow on it. Do not use magenta, pink or purple anywhere in the design itself.`;

// The full instruction for a new design.
// oneLine: for the tall, thin print areas (Vertical Front 10 × 52 cm …): the words go on one line, like a
// banner, and the Design Room turns the picture on its side to run along the strip.
// a customer's (or the text AI's) words as one sentence: ends with exactly one full stop ("…and white." used to
// become "…and white.." in the prompt); a ! or ? is kept as it is
const sentence = (text) => {
  const t = String(text || "").trim().replace(/[.\s]+$/, "");
  return /[!?]$/.test(t) ? t : `${t}.`;
};
export function newDesignPrompt({ subject, style, teeColour, teeIsDark, variation, of, oneLine = false }) {
  return [
    `Artwork to be printed on a ${teeColour} t-shirt.`,
    `Subject: ${sentence(subject)}`,
    `Style: ${AI_STYLES[style] || AI_STYLES["Bold mascot"]}.`,
    `Rules: one centred design that fills most of the picture. ${BACKGROUND_RULE}`,
    "Do not draw a t-shirt, a mockup, a person wearing it, a frame or a border. No watermark or signature.",
    `Use colours that stand out on a ${teeColour} t-shirt.`,
    "Only include words if the subject asks for them, spelled exactly as written.",
    oneLine ? "Layout: ALL the words on ONE single straight line, reading left to right, like a long banner that fills the picture's width. Do not stack the words on several lines. Keep any decoration small and in line with the words." : "",
    of > 1 ? `This is option ${variation} of ${of}: make its composition clearly different from the other options.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
export const changeDesignPrompt = (change) =>
  `Edit this t-shirt design: ${sentence(change)} Keep everything else the same, including the flat plain background. Do not add a t-shirt, a frame or a watermark.`;

// "Copy this design" (a photo sent in the chat): the customer photographed a t-shirt, hoodie, poster… with a print
// on it and wants that print on their tee. Only the print comes back — flat, straight, clean, as close as possible.
// change: what to change while copying ("the name KINGS XI instead of LIONS"), else the same design.
// design / words: what the text AI read in the photo (PhotoPlan) — a description of the print and its exact words, so
// the picture AI doesn't have to make out small or wrinkled letters itself (the usual way a copy goes wrong).
export const copyDesignPrompt = ({ change = "", design = "", words = [], teeColour, teeIsDark }) =>
  [
    "This photo shows a printed design on a garment or an object (a t-shirt, hoodie, cap, poster, sticker or similar).",
    `Recreate ONLY that printed design as clean, flat, front-facing artwork ready to print on a ${teeColour} t-shirt.`,
    design ? `The design shows: ${design.replace(/[.\s]*$/, ".")}` : "",
    words.length ? `The design's words, to be spelled exactly like this (same letters, capitals, numbers and punctuation): ${words.map((w) => `“${w}”`).join(", ")}.${change ? " (The change below comes first: where it replaces a word, use the new word.)" : " Write no other words."}` : "",
    "Remove the garment, the fabric and its texture, folds, wrinkles, seams, shadows, glare, the lighting and any person, hand or background.",
    "Straighten it as if it had been scanned flat: undo the camera angle and the curve of the fabric.",
    "Keep the same shapes, colours, layout and proportions as exactly as possible, and spell every word exactly as it appears.",
    "Make it sharp and high resolution, with crisp edges; do not add anything that is not in the design.",
    change ? `Then make this change to it: ${sentence(change)} Keep everything else the same.` : "",
    `${BACKGROUND_RULE} Do not draw a t-shirt, a mockup, a frame or a watermark.`,
  ]
    .filter(Boolean)
    .join(" ");

// "Something like this, but…" (a photo sent in the chat as a reference): a new design in the requested style that
// takes its look, layout or mood from the photo.
// (23 Oct 2026: made stricter — customers asking for "a design like this" got the same design back)
export const inspiredDesignPrompt = (ask) =>
  `${newDesignPrompt(ask)} The attached image is only a REFERENCE the customer likes: take its style, colour palette, mood and theme, and create completely new, original artwork of the subject above. Do not copy or trace the image: use a different composition and layout, different characters or figures, and do not reuse its text, names, logos or brand marks (only words the subject asks for). Someone comparing the two should see a new design in the same spirit, not the same picture.`;

// The answer's shape differs a little between models, so the picture is found by looking for it.
function findImage(node, depth = 0) {
  if (!node || typeof node !== "object" || depth > 8) return null;
  if (typeof node.data === "string" && node.data.length > 500 && (node.type === "image" || String(node.mime_type || node.mimeType || "").startsWith("image/"))) {
    return { data: node.data, mime: node.mime_type || node.mimeType || "image/jpeg" };
  }
  for (const value of Array.isArray(node) ? node : Object.values(node)) {
    const hit = findImage(value, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/**
 * Asks the AI for one picture.
 * @param prompt  the full instruction
 * @param image   optional { data: Buffer, mime } — a picture to change
 * @param images  optional more pictures [{ data, mime }] sent after `image` (a sheet and a logo)
 * @param ratio   e.g. "1:1"
 * @param size    "1K" (about 1,000 px, for choosing a design), "2K" (a concept sheet, 1.5× the price) or "4K" (about 4,000 px, for printing; costs about 3× as much)
 * @returns { buffer, mime }
 */
export async function generateImage({ prompt, image, images = [], ratio = "1:1", size = "1K" }) {
  // (the stand-in honours the size too: a "4K" copy comes back 2,048 px wide, so print checks behave as with the real service)
  // (21 Nov 2026, laptop checks only) AI_MOCK_PICTURE = a real picture file the stand-in gives back for 4K pictures, so
  // what happens after the AI (cut-out, splitting a laid-out side) can be tried on a real drawing at no cost
  if (mock() && size === "4K" && process.env.AI_MOCK_PICTURE?.trim()) {
    const { readFile } = await import("fs/promises");
    const file = process.env.AI_MOCK_PICTURE.trim();
    return { buffer: await readFile(file), mime: /.png$/i.test(file) ? "image/png" : "image/jpeg" };
  }
  if (mock()) return { buffer: mockPng(prompt + (image ? "changed" : ""), size === "4K" ? 2048 : size === "2K" ? 1024 : 512), mime: "image/png" };
  const key = apiKey();
  if (!key) throw Object.assign(new Error("The design maker is not set up yet."), { status: 503 });

  const input = [{ type: "text", text: prompt }];
  // image: a picture to change or copy from; images: more of them (a concept sheet AND the customer's logo), in order
  for (const im of [image, ...images].filter(Boolean)) input.push({ type: "image", mime_type: im.mime || "image/png", data: im.data.toString("base64") });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), size === "4K" ? TIMEOUT_4K_MS : TIMEOUT_MS);
  let res;
  let json;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: aiImageModel(), input, response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: ratio, image_size: size === "4K" ? "4K" : size === "2K" ? "2K" : "1K" } }),
      signal: ctrl.signal,
    });
    // (14 Dec 2026) the answer itself (a 4K picture is 10+ MB of text) is read inside the time limit too. The timer used
    // to stop as soon as the headers came, so an answer that stalled half-way kept the customer (and the print queue,
    // one job at a time) waiting until the connection gave up, many minutes later. A body cut short by the time limit
    // is "took too long", never "no picture" (that would be taken for a refusal and sent to Grok).
    json = await res.json().catch((err) => {
      if (ctrl.signal.aborted) throw err;
      return null;
    });
  } catch (err) {
    throw Object.assign(new Error(err.name === "AbortError" || ctrl.signal.aborted ? "The design maker took too long. Please try again." : "Could not reach the design maker. Please try again."), { status: 502 });
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    // keep Google's reason in the server log only — it can mention the account or the key
    console.error("[ai] image request failed:", res.status, json?.error?.message || json?.error?.status || "");
    const refused = res.status === 400 && /safety|policy|blocked|prohibited/i.test(json?.error?.message || "");
    const noBilling = res.status === 403 || res.status === 429;
    throw Object.assign(
      new Error(
        refused
          ? // Google's picture service decides this, not us. It gives no reason; in practice it is nearly always
            // a real, named person (a famous player, actor, politician) or a protected character.
            "The picture service refused this one. It usually refuses real, named people (famous players, actors) and some well-known characters. Try it without the name — for example “a footballer in a blue and white striped jersey kicking a ball”. You were not charged for it."
          : noBilling
            ? "The design maker is unavailable right now. Please try again later."
            : "The design maker had a problem. Please try again.",
      ),
      { status: refused ? 422 : 502 },
    );
  }
  const found = findImage(json);
  if (!found) {
    console.error("[ai] no picture in the answer");
    // (with a photo, an answer without a picture is nearly always a quiet refusal — the caller can treat it as one)
    throw Object.assign(new Error("No design came back. Try describing it differently."), { status: 502, noImage: true });
  }
  return { buffer: Buffer.from(found.data, "base64"), mime: found.mime };
}
