// studio/shopPlaces.js — "AI: suggest where it prints" on Add a tee (4 Dec 2026)
//
// The owner: "if we upload the designs the AI itself should suggest what are the multiple possible positions the design
// can be kept and from that the admin can select the good t-shirts and make the tees". Here, for free, before the AI:
// which print places each picture fits on the style (sharp enough, and not tiny in a wrongly shaped area); the AI
// (server services/shopPlaces.js) then picks layouts from them, and a layout becomes a tee through buildShopTee.
import { BACK_SPOTS, FRONT_SPOTS, SLEEVE_SPOTS, printDpi } from "./shopTeeBuilder";
import { wholeFit } from "./trendTee";
import { areaCm } from "./teeModel";

export const MIN_DPI = 150; // under this a print looks soft (shopAddUtils sharpness)
export const MIN_FILL = 0.3; // the picture must cover at least this share of the area: a square picture is not put in a thin strip

const PLACES = [...FRONT_SPOTS.map((s) => ({ ...s, side: "front" })), ...BACK_SPOTS.map((s) => ({ ...s, side: "back" })), ...SLEEVE_SPOTS.map((s) => ({ ...s, side: "sleeve" }))].filter((s) => s.key !== "none");
const round1 = (n) => Math.round(n * 10) / 10;
export const placeLabel = (key) => PLACES.find((p) => p.key === key)?.label || key;
export const placeSide = (key) => PLACES.find((p) => p.key === key)?.side || "";

/**
 * The places one picture fits on a style. pic: { w, h }; catalog: the style's print areas (GET /api/print-positions);
 * size: the size the shop tees are made on (shopSize).
 * -> { fits: [{ key, side, label, areaCm, printCm, dpi, fill }], left: [{ key, label, why }] } — left: places it doesn't fit
 */
export function placesFor(pic, catalog = [], size = "M") {
  const fits = [];
  const left = [];
  if (!pic?.w || !pic?.h) return { fits, left };
  for (const place of PLACES) {
    const areaKey = place.key === "both-sleeves" ? "left-sleeve" : place.key;
    const pos = catalog.find((p) => p.key === areaKey);
    if (!pos) continue; // the style hasn't got this area
    const fillPct = place.key === "full-back" ? 92 : 100;
    const fit = wholeFit(pos, size, pic.w, pic.h, fillPct);
    const [aw, ah] = areaCm(pos, size);
    const printCm = [round1((aw * fit.width) / 100), round1((ah * fit.height) / 100)];
    const dpi = printDpi(pic, pos, size, fillPct) || 0;
    const fill = (fit.width * fit.height) / 10000;
    if (fill < MIN_FILL) left.push({ key: place.key, label: place.label, why: "wrong shape" });
    else if (dpi < MIN_DPI) left.push({ key: place.key, label: place.label, why: "would print soft" });
    else fits.push({ key: place.key, side: place.side, label: place.label, areaCm: [round1(aw), round1(ah)], printCm, dpi, fill: Math.round(fill * 100) / 100 });
  }
  return { fits, left };
}

/** The pictures the admin added -> what the server is sent: { pictures: [{ box, url }], choices: { box: fits } }. */
export function placesRequest(uploaded, catalog, size) {
  const pictures = [];
  const choices = {};
  for (const box of ["front", "back", "sleeve"]) {
    const pic = uploaded[box];
    if (!pic?.url) continue;
    const { fits } = placesFor(pic, catalog, size);
    pictures.push({ box, url: pic.url });
    if (fits.length) choices[box] = fits.map(({ key, areaCm: a, printCm, dpi }) => ({ key, areaCm: a, printCm, dpi }));
  }
  return { pictures, choices };
}

/**
 * A layout (the AI's: { places: [{ picture: box, spot }] }) -> buildShopTee's pictures and places.
 * pics: { front, back, sleeve } (the admin's pictures, any shape buildShopTee takes).
 */
export function layoutTee(layout, pics) {
  const out = { front: null, frontSpot: "none", back: null, backSpot: "none", sleeve: null, sleeveSpot: "none" };
  for (const p of layout?.places || []) {
    const side = placeSide(p.spot);
    const pic = pics[p.picture];
    if (!side || !pic || out[side]) continue;
    out[side] = pic;
    out[`${side}Spot`] = p.spot;
  }
  return out;
}

// a few words for each place, for a layout's title and the end of its tee's name
const SHORT = {
  "left-chest": "Chest Logo", "right-chest": "Right Chest", "centre-front": "Chest", "chest-line": "Chest Line", "mid-front": "Mid Front", "full-front": "Big Front",
  "vertical-front": "Down Front", "front-left-vertical": "Left Strip", "front-right-vertical": "Right Strip", "lower-left": "Hem Left", "lower-right": "Hem Right",
  "full-back": "Big Back", nape: "Neck", "top-back": "Top Back", "centre-back": "Centre Back", "mid-back": "Mid Back", "lower-back": "Lower Back", "vertical-back": "Down Back",
  "left-sleeve": "Left Sleeve", "right-sleeve": "Right Sleeve", "both-sleeves": "Sleeves",
};
const ORDER = { front: 0, back: 1, sleeve: 2 };
/** A layout changed by hand: its few words from its places — "Chest Logo + Neck". */
export const layoutShort = (places = []) =>
  [...places]
    .sort((a, b) => (ORDER[placeSide(a.spot)] ?? 3) - (ORDER[placeSide(b.spot)] ?? 3))
    .map((p) => SHORT[p.spot] || placeLabel(p.spot))
    .join(" + ");

/** In plain words: "Front: small logo on the chest · Back: big on the back". */
export function layoutWords(layout) {
  const word = { front: "Front", back: "Back", sleeve: "Sleeve" };
  return (layout?.places || []).map((p) => `${word[placeSide(p.spot)] || ""}: ${placeLabel(p.spot).toLowerCase()}`).join(" · ");
}

/** The name a layout's tee gets: the tee's name, with the layout's few words when more than one layout is made. */
export function layoutName(base, layout, howMany) {
  const name = String(base || "").replace(/\s+/g, " ").trim();
  const short = String(layout?.short || "").replace(/\s+/g, " ").trim();
  return howMany > 1 && short ? `${name} – ${short}` : name;
}
