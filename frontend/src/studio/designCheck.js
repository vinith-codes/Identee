// studio/designCheck.js
//
// The "design check": looks over a design before review and lists things
// that would print badly, each with a one-tap fix. Plain rules, no AI.
//
//   blurry   an uploaded picture stretched beyond what its pixels allow (15 Nov 2026: with the shop's
//            enlarger on, a "small photo" note with "Make it smaller" / "Keep this size")
//   small    letters too small to read on fabric
//   contrast ink colour too close to the tee colour
//   outside  part of an item hangs over the print area's edge (it gets cut)
// and for a print in a free place (a spot, data/panelModel.js — 14 Nov 2026), in place of "hangs over the edge":
//   too near the collar / side seam / hem, bigger than the biggest print (on the size being looked at: the print is
//   moved or shrunk there), two prints within 1 cm (pressed as one), an item reaching past its print's box
// A fix that changes a whole spot is a spotFix (panelModel.js applySpotFix), plain data so it can be kept in the chat.
import { JOIN_CM, SAFE_CM, maxPrintFor, nearPairs, spotLimits } from "./panelModel";

export const MIN_DPI = 100; // below this a print looks soft
const GOOD_DPI = 150;
const MIN_LETTER_CM = 0.8; // letter size (font size) that still reads on fabric
const GOOD_LETTER_CM = 1.2;

const rgb = (hex) => {
  const n = parseInt(String(hex || "#000").replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const light = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * @param elements   the design (layout v2: x / y / width / height in % of the print area)
 * @param positions  the garment's print areas
 * @param opts       { fabricHex, inkDefault, cmOf(position) -> { wCm, hCm }, garment, size, maxPrint (for the spots),
 *                    sizes (the tee sizes a spot is checked on; default: size) }
 * @returns [{ id, elId, position, kind, text, fixLabel, patch, measure, spotFix? }]
 *          patch is what the fix changes on the element; measure = re-measure the text after it;
 *          spotFix (a spot) = what the fix changes on the whole print
 */
// How sharp a picture will print: dots per inch now, and after the shop has it enlarged for printing.
// (Before printing, the admin can have a low picture redrawn about 4× larger — see "Prepare for print" in the
// order's print files. So a picture is only called blurry when it would still be low AFTER that; otherwise
// customers swap a perfectly good design for no reason.)
// 15 Nov 2026: the enlarger is now Topaz (Real-ESRGAN only as its backup). It enlarges up to 4× well and has no
// 4,000 px ceiling any more, so with the enlarger on the rule looks at the picture's OWN pixels: under 75 DPI at
// its print size it may look soft even after 4× (the customer is told, and may keep it); "Make it smaller" makes
// it the biggest size that still has 100 DPI of its own. Without the enlarger (the admin Studio) nothing changed.
const ENLARGE_BY = 4;
export const SOFT_OWN_DPI = 75; // with the enlarger on: below this (own pixels) a photo may look soft
export const SMALLER_DPI = 100; // "Make it smaller" goes down to this (own pixels)
export const SMALL_PHOTO = "This photo is small, so it may look soft printed this big.";
export function printSharpness(pxW, printCm, canEnlarge = true) {
  const inches = printCm / 2.54;
  const now = pxW / inches;
  const printed = canEnlarge ? (pxW * ENLARGE_BY) / inches : now;
  // soft: what the customer is warned about (with the enlarger: own pixels under 75 DPI; without: under 100 DPI)
  const soft = canEnlarge ? now < SOFT_OWN_DPI : now < MIN_DPI;
  return { now, printed, soft };
}

//   kept   Map elId -> width (%) at which the customer chose "Keep this size": no small-photo note for it again
//          unless the picture is made bigger than that (15 Nov 2026)
export function checkDesign(elements, positions, { fabricHex, inkDefault, cmOf, canEnlarge = true, kept = null, garment = null, size = "M", sizes = null, maxPrint = null }) {
  const issues = [];
  for (const el of elements) {
    const pos = positions.find((p) => p.key === el.position);
    if (!pos) continue;
    const { wCm, hCm } = cmOf(pos);
    const name = el.type === "text" ? `“${String(el.text || "").replace(/\s+/g, " ").trim().slice(0, 24)}”` : "The picture";
    const add = (kind, text, fixLabel, patch, measure = false, more = {}) => issues.push({ id: `${el.id}:${kind}`, elId: el.id, position: pos.key, area: pos.label, kind, text, fixLabel, patch, measure, ...more });

    // with the shop's enlarger (Topaz): a photo whose own pixels give under 75 DPI at its print size (15 Nov 2026).
    // Only a note: the customer may keep it. "Make it smaller" keeps its centre and gives it 100 DPI of its own.
    if (canEnlarge && el.type === "image" && el.pxW) {
      const printCm = ((el.width || 0) / 100) * wCm;
      const now = printSharpness(el.pxW, printCm, true).now;
      const keptAt = kept?.get?.(el.id);
      if (printCm > 0 && now < SOFT_OWN_DPI && !(keptAt != null && (el.width || 0) <= keptAt + 0.01)) {
        const k = now / SMALLER_DPI;
        const width = (el.width || 0) * k;
        const height = (el.height || 0) * k;
        add(
          "blurry",
          `${pos.label}: ${SMALL_PHOTO}`,
          "Make it smaller",
          { width, height, x: (el.x || 0) + ((el.width || 0) - width) / 2, y: (el.y || 0) + ((el.height || 0) - height) / 2 },
          false,
          { keepLabel: "Keep this size", keepWidth: el.width || 0 },
        );
      }
    }

    // without the enlarger (the admin Studio): as before
    if (!canEnlarge && el.type === "image" && el.pxW) {
      const printCm = ((el.width || 0) / 100) * wCm;
      const dpi = printSharpness(el.pxW, printCm, canEnlarge).printed; // as it will be printed
      if (dpi < MIN_DPI) {
        const k = dpi / GOOD_DPI; // shrink until it is sharp, around its centre
        const width = Math.max(6, (el.width || 0) * k);
        const height = Math.max(6, (el.height || 0) * k);
        add("blurry", `${name} on ${pos.label} is stretched to ${printCm.toFixed(0)} cm and will print blurry.`, `Make it ${((width / 100) * wCm).toFixed(0)} cm wide (prints sharp)`, {
          width,
          height,
          x: (el.x || 0) + ((el.width || 0) - width) / 2,
          y: (el.y || 0) + ((el.height || 0) - height) / 2,
        });
      }
    }

    if (el.type === "text") {
      const letterCm = ((el.fontSizePct || 0) / 100) * hCm;
      if (letterCm < MIN_LETTER_CM) {
        add("small", `${name} on ${pos.label} is only about ${Math.round(letterCm * 10)} mm tall. It may be hard to read.`, "Make it bigger", { fontSizePct: (GOOD_LETTER_CM / hCm) * 100 }, true);
      }
      if (contrast(el.color || "#000000", fabricHex) < 1.6) {
        add("contrast", `${name} on ${pos.label} is almost the same colour as the tee. It will hardly show.`, "Use a colour that stands out", { color: inkDefault });
      }
    }

    // hanging over the edge (rotated a quarter turn: its width runs down the area)
    const turned = Math.abs((el.rotation || 0) % 180) === 90;
    const w = turned ? ((el.height || 0) * hCm) / wCm : el.width || 0;
    const h = turned ? ((el.width || 0) * wCm) / hCm : el.height || 0;
    const cx = (el.x || 0) + (el.width || 0) / 2;
    const cy = (el.y || 0) + (el.height || 0) / 2;
    const over = Math.max(w / 2 - cx, cx + w / 2 - 100, h / 2 - cy, cy + h / 2 - 100);
    if (over > 2 && pos.spot) {
      // a free place's page is its box: the box grows round the item (then the checks below see if it still fits the tee)
      add("outside", `${name} reaches past the edge of ${pos.label}. That part would be cut off.`, "Fit the print round it", {}, false, { spotFix: { kind: "rebox", key: pos.key } });
    } else if (over > 2) {
      const k = Math.min(1, 96 / w, 96 / h); // shrink only if it cannot fit at all
      const hw = (w * k) / 2;
      const hh = (h * k) / 2;
      const nx = Math.min(100 - hw - 1, Math.max(hw + 1, cx));
      const ny = Math.min(100 - hh - 1, Math.max(hh + 1, cy));
      const width = (el.width || 0) * k;
      const height = (el.height || 0) * k;
      add(
        "outside",
        `${name} hangs over the edge of ${pos.label}. That part would be cut off.`,
        "Move it inside",
        // (14 Dec 2026) words get their new width and height too: the room measures the smaller words again keeping
        // the middle (x + width / 2) — with the old, wider width kept it worked the middle out far to the right, and
        // "Move it inside" threw over-wide words off the area (x 93 % for words 96 % wide, found on the phone check)
        { x: nx - width / 2, y: ny - height / 2, ...(k < 1 ? (el.type === "text" ? { fontSizePct: (el.fontSizePct || 10) * k, width, height } : { width, height }) : {}) },
        el.type === "text" && k < 1,
      );
    }
  }
  return [...issues, ...spotIssues(elements, positions, { garment, size, sizes, maxPrint })];
}

// The free places (spots) on every tee size the check is asked about (the room: every size the garment comes in, so
// a print designed on M that moves on 2XL says so): moved or shrunk to keep clear of the seams, or close to another
// print. `on` = "size M" or "sizes 2XL and 3XL"; top = how far below the collar seam a print starts on those sizes.
const sizesInWords = (list) => (list.length === 1 ? `size ${list[0]}` : `sizes ${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
const cmWords = (n) => String(Math.ceil(n * 10 - 1e-6) / 10);
const SPOT_SAYS = {
  big: (p, on, [w, h]) => [`${p.label} is bigger than the biggest print on ${on} (${w} × ${h} cm), so it prints smaller there.`, "Make it fit"],
  collar: (p, on, mp, top) =>
    p.side === "left" || p.side === "right"
      ? [`${p.label} is too near the shoulder seam on ${on}. A print keeps ${SAFE_CM.shoulder} cm clear of it, so it moves down.`, "Move it down"]
      : top > SAFE_CM.collar + 0.05
        ? [`${p.label} is too near the collar opening on ${on}. A print starts at least ${cmWords(top)} cm below the collar seam on this top, so it moves down.`, "Move it down"]
        : [`${p.label} is too near the collar on ${on}. A print keeps ${SAFE_CM.collar} cm clear of the collar seam, so it moves down.`, "Move it down"],
  hem: (p, on) =>
    p.side === "left" || p.side === "right"
      ? [`${p.label} is too near the sleeve's hem on ${on}. A print keeps ${SAFE_CM.sleeveHem} cm clear of it, so it moves up.`, "Move it up"]
      : [`${p.label} is too near the hem on ${on}. A print keeps ${SAFE_CM.hem} cm clear of it, so it moves up.`, "Move it up"],
  side: (p, on) =>
    p.side === "left" || p.side === "right"
      ? [`${p.label} is too wide for the sleeve on ${on}, so it prints smaller there.`, "Make it fit"]
      : [`${p.label} is too near the side seam on ${on}. A print keeps ${SAFE_CM.sideSeam} cm in from it, so it moves in.`, "Move it in"],
};
function spotIssues(elements, positions, { garment, size, sizes, maxPrint }) {
  const usedKeys = [...new Set(elements.map((e) => e.position))];
  const firstEl = (key) => elements.find((e) => e.position === key);
  const looked = sizes?.length ? sizes : [size];
  const out = [];
  for (const p of positions.filter((x) => x.spot && usedKeys.includes(x.key))) {
    // the first reason, and every size it happens on (the fix is worked out when tapped: panelModel.js applySpotFix)
    const why = ["big", "collar", "hem", "side"].find((k) => looked.some((sz) => p.clamped?.[sz]?.includes(k)));
    if (!why) continue;
    const on = looked.filter((sz) => p.clamped?.[sz]?.includes(why));
    const [text, fixLabel] = SPOT_SAYS[why](p, sizesInWords(on), maxPrintFor(maxPrint, on[0], p.side), spotLimits(garment, on[0], p.side, maxPrint).top);
    out.push({ id: `${p.key}:spot-${why}`, elId: firstEl(p.key)?.id, position: p.key, area: p.label, kind: `spot-${why}`, text, fixLabel, patch: {}, measure: false, spotFix: { kind: "fit", key: p.key, sizes: on } });
  }
  for (const [a, b] of nearPairs(positions, usedKeys, size, garment)) {
    const [one, two] = a.spot ? [a, b] : [b, a];
    out.push({
      id: `${one.key}+${two.key}:join`,
      elId: firstEl(one.key)?.id,
      position: one.key,
      area: one.label,
      kind: "join",
      text: `${one.label} and ${two.label} are less than ${JOIN_CM} cm apart, so they would be pressed as one print.`,
      fixLabel: "Join them into one print",
      patch: {},
      measure: false,
      spotFix: { kind: "join", keys: [one.key, two.key] },
    });
  }
  return out;
}

// Ink colours from the palette that show well on this tee, best first.
export const inksFor = (fabricHex, palette) =>
  [...palette]
    .map((c) => [c, contrast(c, fabricHex)])
    .filter(([, k]) => k >= 2.2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([c]) => c);
