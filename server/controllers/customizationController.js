// controllers/customizationController.js

import mongoose from "mongoose";
import Customization from "../models/customizationModel.js";
import GarmentType from "../models/garmentTypeModel.js";
import Order, { LIVE_ORDERS } from "../models/orderModel.js";
import PrintSheetDay from "../models/printSheetDayModel.js";
import User from "../models/userModel.js";
import { customizationLine } from "../services/checkoutService.js";
import { uploadFile, deleteStoredFile, isLocalUploadPath } from "../utils/imageStorage.js";
import { fromAddress, isEmail, mailer } from "../utils/mailer.js";
import { siteAddress } from "../utils/siteAddress.js";
import { publicBase } from "./printFileController.js";
import { rememberPictures } from "./myPictureController.js";
import { readyPictures, readyPrintCopies } from "../utils/shopRules.js";
import { WALL_LOCKED, lockedView } from "../services/wall.js";
import { tellCart } from "../services/wallSales.js";
import WallPost from "../models/wallPostModel.js";
import ReadyDesign from "../models/readyDesignModel.js";
import Product from "../models/productModel.js";
import { positionsForGarment, catalogForGarment, overlappingPairs, maxPrintBySize, CATALOG_BY_KEY, SIZES, SIZE_GROUPS } from "../data/printPositions.js";
import { MAX_SPOTS, SPOT_SIDES, isSpotKey, overlapPair, panelKind, spotLabel, spotPosition, spotProblem } from "../data/panelModel.js";

const MAX_ELEMENTS = 40;
const clampNum = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};
const HEX = /^#[0-9a-f]{3,8}$/i;

// Image sources must be files we host: our Cloudinary account or a legacy
// local upload path — never an arbitrary external URL.
// (14 Dec 2026) and never "/uploads/../…": that passed the old check, so a design could store a src pointing at any
// path on the server, which the print job then fetched (utils/imageStorage.js isLocalUploadPath)
export const isOurImage = (src) => {
  const s = String(src || "");
  const cloud = process.env.CLOUDINARY_NAME?.trim();
  return Boolean(
    (cloud && s.startsWith(`https://res.cloudinary.com/${cloud}/`)) ||
    isLocalUploadPath(s)
  );
};

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

// Validates + normalises one layout-v2 element from the client.
// `positionByKey` = the print positions this garment offers.
const cleanElement = (positionByKey) => (el, i) => {
  const pos = positionByKey[el?.position];
  if (!pos) throw badRequest(`Element ${i + 1}: this print position isn't available on this garment`);

  const base = {
    type: el.type,
    position: pos.key,
    side: pos.side,
    x: clampNum(el.x, -50, 150, 0),
    y: clampNum(el.y, -50, 150, 0),
    width: clampNum(el.width, 2, 200, 50),
    height: clampNum(el.height, 2, 200, 20),
    rotation: clampNum(el.rotation, -360, 360, 0),
    zIndex: clampNum(el.zIndex, -1000, 1000, 0),
    // a free place: its box (the same, checked one on every element of the spot — cleanSpots)
    ...(pos.spot ? { spot: pos.spot } : {}),
    // see-through and mirrored (the admin's Studio, 25 Oct 2026); left out when they are the defaults
    ...(el.opacity != null && Number(el.opacity) < 1 ? { opacity: clampNum(el.opacity, 0.05, 1, 1) } : {}),
    ...(el.flipH ? { flipH: true } : {}),
    ...(el.flipV ? { flipV: true } : {}),
    // a shop collection's own logo, locked in place (the GTA tees, 23 Nov 2026); left out on everything else
    ...(el.fixed === true ? { fixed: true } : {}),
  };

  if (el.type === "image") {
    if (!isOurImage(el.src)) throw badRequest(`Element ${i + 1}: image must be uploaded to IDENTEE`);
    return {
      ...base,
      src: el.src,
      artDesignId: mongoose.isValidObjectId(el.artDesignId) ? el.artDesignId : undefined,
      // (21 Nov 2026) a part of the AI's laid-out side (the Assistant replaces these when that side is made again)
      ...(AI_PIECES.includes(el.aiLayout) ? { aiLayout: el.aiLayout } : {}),
      // the 4K copy made for printing (the Studio's "Sharpen for print", 25 Oct 2026) and its width in px
      ...(el.printSrc && isOurImage(el.printSrc) ? { printSrc: el.printSrc, printW: clampNum(el.printW, 1, 20000, 0) || undefined } : {}),
    };
  }

  if (el.type === "text") {
    const text = String(el.text || "").slice(0, 200);
    if (!text.trim()) throw badRequest(`Element ${i + 1}: text is empty`);
    return {
      ...base,
      text,
      fontFamily: String(el.fontFamily || "Arial").slice(0, 60),
      fontSizePct: clampNum(el.fontSizePct, 1, 100, 15),
      color: HEX.test(el.color) ? el.color : "#000000",
      bold: !!el.bold,
      italic: !!el.italic,
      underline: !!el.underline,
      align: ["left", "center", "right", "justify"].includes(el.align) ? el.align : "center",
      effect: ["straight", "arc-up", "arc-down"].includes(el.effect) ? el.effect : "straight",
      // spacing and outline are in % of the letter size, so they scale with the print
      letterSpacingPct: clampNum(el.letterSpacingPct, -10, 60, 0),
      lineHeight: clampNum(el.lineHeight, 0.7, 2.5, 1.05),
      strokeWidthPct: clampNum(el.strokeWidthPct, 0, 20, 0),
      strokeColor: HEX.test(el.strokeColor) ? el.strokeColor : undefined,
      note: el.note ? String(el.note).slice(0, 300) : undefined,
      role: ["name", "number"].includes(el.role) ? el.role : undefined,
      link: ["team", "solo"].includes(el.link) ? el.link : undefined,
    };
  }

  throw badRequest(`Element ${i + 1}: unknown element type`);
};

// GET /api/customizations/print-positions  (public)
// ?garment=<key> returns that garment's offered areas (set in the admin
// wizard); without it, the 6 standard ones.
export const getPrintPositions = async (req, res) => {
  try {
    const key = req.query.garment ? String(req.query.garment) : null;
    const garment = key ? await GarmentType.findOne({ key }).lean() : null;
    const { positions, scales } = positionsForGarment(garment);
    res.set("Cache-Control", "public, max-age=60");
    // maxPrint: the biggest print a free place can be on each size and side (data/panelModel.js maxPrintFor)
    res.json({ positions, scales, sizes: SIZES, sizeGroups: SIZE_GROUPS, maxPrint: maxPrintBySize(garment) });
  } catch (err) {
    res.status(500).json({ message: err.message || "Could not load print positions" });
  }
};

// POST /api/customizations/upload-design  (login required; multipart "design")
export const uploadDesignImage = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "No file uploaded" });
  // the customer's own photo or logo goes on My pictures, its file name kept for finding it again ("college logo").
  // (ai-design.png: an older AI picture the design room cut out again — it is on My pictures already)
  const name = String(req.file.originalname || "");
  if (!/^ai-design/i.test(name)) {
    const words = name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_.]+/g, " ").replace(/\b(img|image|photo|cut out|dsc|whatsapp|screenshot|pxl)\b|\d{3,}/gi, " ").replace(/\s+/g, " ").trim();
    await rememberPictures(req.user?._id, [{ url: req.file.path, kind: "photo", about: words }]);
  }
  res.status(201).json({ path: req.file.path });
};

// Mockup pictures arrive as small JPEG/PNG data URLs (made in the browser
// from the 3D view) and are stored in Cloudinary identee/mockups.
// "label" (13 Nov 2026): a close-up of the IDENTEE neck label printed inside the back neck — for the customer's
// cart and order pages only; the print files take the four sides' pictures, never this one.
const MOCKUP_VIEWS = ["front", "back", "left", "right", "label"];
const MAX_MOCKUP_BYTES = 800 * 1024;
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

export async function storeMockups(mockups) {
  if (!mockups || typeof mockups !== "object") return null;
  // checked first, then the four uploaded together (one after another made every Save wait four times as long)
  const files = [];
  for (const view of MOCKUP_VIEWS) {
    const m = DATA_URL.exec(String(mockups[view] || ""));
    if (!m) continue;
    const buffer = Buffer.from(m[2], "base64");
    if (buffer.length > MAX_MOCKUP_BYTES) throw badRequest("A mockup picture is too large");
    files.push({ view, buffer, type: m[1] });
  }
  const stored = await Promise.all(files.map((f) => uploadFile(f.buffer, `image/${f.type}`, "mockups", `${f.view}.${f.type === "jpeg" ? "jpg" : f.type}`)));
  const out = Object.fromEntries(files.map((f, i) => [f.view, stored[i].url]));
  return Object.keys(out).length ? out : null;
}

// Is a mockup picture still used by anything other than design `exceptId`?
// (14 Dec 2026) Mockup pictures are shared: a customer's copy of a Shop your IDENTEE tee points at the shop tee's own
// pictures, and the same files are on the shop's product cards, Wall posts and orders' thumbnails. This used to look
// at other designs only, so a customer re-saving or deleting their copy of a shop tee deleted the shop tee's pictures.
export async function mockupInUse(url, exceptId) {
  const sides = (prefix) => MOCKUP_VIEWS.map((v) => ({ [`${prefix}${v}`]: url }));
  const uses = await Promise.all([
    Customization.exists({ _id: { $ne: exceptId }, $or: sides("mockups.") }),
    ReadyDesign.exists({ $or: [...sides("mockups."), ...sides("colours.mockups.")] }),
    Product.exists({ images: url }),
    WallPost.exists({ $or: [{ image: url }, ...sides("mockups.")] }),
    Order.exists({ "orderItems.image": url }),
  ]);
  return uses.some(Boolean);
}

// Delete mockup files nothing else still points at (duplicates and shop-tee copies share them). If a check fails,
// nothing is deleted.
async function dropMockups(mockups, exceptId) {
  for (const view of MOCKUP_VIEWS) {
    const url = mockups?.[view];
    if (!url) continue;
    if (!(await mockupInUse(url, exceptId))) await deleteStoredFile(url);
  }
}

/* ---------- prints in free places ("spots", 14 Nov 2026: data/panelModel.js, docs/FREE_PLACEMENT.md) ---------- */
// the Assistant's pieces an element can be part of (aiLayout: placed as on the mockup — no print limits, 21 Nov 2026)
const AI_PIECES = ["front", "back", "sleeve", "sleeve2"];
const r1 = (n) => Math.round(n * 10) / 10;
// One spot's box as sent (el.spot of its first element) -> the box to store, or a clear refusal.
function cleanSpotBox(raw, key, sizes, elements) {
  if (!raw || typeof raw !== "object" || raw.key !== key) throw badRequest("A print in a free place has no place on the tee. Please move it again.");
  if (!SPOT_SIDES.includes(raw.side)) throw badRequest("A print in a free place isn't on the front, back or a sleeve.");
  const num = (v) => Number(v);
  const [downCm, acrossCm, wCm, hCm] = [raw.downCm, raw.acrossCm, raw.wCm, raw.hCm].map(num);
  if (![downCm, acrossCm, wCm, hCm].every(Number.isFinite) || wCm < 1 || hCm < 1 || wCm > 80 || hCm > 80 || downCm < 0 || downCm > 90 || Math.abs(acrossCm) > 45) {
    throw badRequest("A print in a free place has a size or place that can't be printed. Please move it again.");
  }
  if (!sizes.includes(String(raw.base))) throw badRequest("A print in a free place was measured on a size this tee doesn't come in.");
  const label = String(raw.label || "").replace(/\s+/g, " ").trim().slice(0, 30) || spotLabel(raw.side, elements);
  const sleeve = raw.side === "left" || raw.side === "right";
  return {
    key,
    side: raw.side,
    label,
    from: typeof raw.from === "string" && Object.hasOwn(CATALOG_BY_KEY, raw.from) ? raw.from : null,
    downCm: r1(downCm),
    acrossCm: sleeve ? 0 : r1(acrossCm), // a sleeve print sits on the sleeve's centre line (this version)
    wCm: r1(wCm),
    hCm: r1(hCm),
    base: String(raw.base),
    scale: raw.scale === "F" ? "F" : "G",
    // (21 Nov 2026) a print the Assistant placed as on its mockup has no print limits, only the tee itself: kept while
    // the spot still holds one of the Assistant's parts
    ...(raw.free === true && elements.some((e) => e?.position === key && e.type === "image" && AI_PIECES.includes(e.aiLayout)) ? { free: true } : {}),
  };
}

// The spots of a design (elements on "spot-N"), checked: at most MAX_SPOTS, a 3D tee to show them on, each on a side
// the garment prints on, its box inside the safe zone and the biggest print of its size, none overlapping another spot
// or a print area in use, on any size. Each keeps a name of its own (one already taken by another spot or a print
// area gets the next free "Front 3"), so the print team never reads two prints of the same name.
// Returns their positions (the same shape as a print area's, with the checked box as `spot`) for cleanElement.
export function cleanSpots(elements, garment, positions) {
  const keys = [...new Set(elements.map((e) => e?.position).filter((k) => isSpotKey(k) && !Object.hasOwn(CATALOG_BY_KEY, k)))];
  if (!keys.length) return [];
  if (keys.length > MAX_SPOTS) throw badRequest(`A tee can have at most ${MAX_SPOTS} prints in free places. Join some of them or remove one.`);
  if (!panelKind(garment)) throw badRequest("Prints in free places need this garment's 3D design room.");
  const sizes = garment.sizes?.length ? garment.sizes : SIZES; // (the sizes the design room offers)
  const maxPrint = maxPrintBySize(garment);
  const names = new Set([...Object.values(CATALOG_BY_KEY).map((c) => c.label), ...positions.map((p) => p.label)].map((l) => String(l).toLowerCase()));
  const spots = keys.map((key) => {
    const box = cleanSpotBox(elements.find((e) => e?.position === key && e.spot && typeof e.spot === "object")?.spot, key, sizes, elements);
    // a side this garment has no print area on (an admin switched off every sleeve print): the print team doesn't print there
    if (!positions.some((p) => p.side === box.side)) throw badRequest(`${box.label}: this garment isn't printed on ${box.side === "front" || box.side === "back" ? `the ${box.side}` : "the sleeves"}. Please move it.`);
    if (names.has(box.label.toLowerCase())) box.label = spotLabel(box.side, [], [...names]);
    names.add(box.label.toLowerCase());
    const preset = box.from ? positions.find((p) => p.key === box.from) || null : null;
    const problem = spotProblem(box, garment, { preset, maxPrint });
    if (problem) throw badRequest(`${box.label}: ${problem}. Please move or shrink it.`);
    return spotPosition(box, garment, { preset, maxPrint });
  });
  const used = positions.filter((p) => elements.some((e) => e?.position === p.key));
  const pair = overlapPair(spots, used, garment);
  if (pair) throw badRequest(`${pair[0].label} and ${pair[1].label} overlap on the tee — move one of them.`);
  return spots;
}

// Validates garment / colour / size / elements; returns the fields to store.
export async function cleanDesign(body) {
  const { garmentType, color, elements, size, name, players } = body;
  if (!garmentType || !color) throw badRequest("garmentType and color are required");
  if (!Array.isArray(elements) || elements.length === 0) throw badRequest("Add at least one design element before saving");
  if (elements.length > MAX_ELEMENTS) throw badRequest(`A design can have at most ${MAX_ELEMENTS} elements`);
  const garment = await GarmentType.findOne({ key: String(garmentType), isActive: true });
  if (!garment) throw badRequest("This garment is not available");
  // The size the customer designed for must be one this garment comes in.
  const sizes = garment.sizes?.length ? garment.sizes : SIZES;
  if (size !== undefined && size !== null && !sizes.includes(String(size))) {
    throw badRequest("This size isn't available for this garment");
  }
  const positions = positionsForGarment(garment).positions;
  const positionByKey = Object.fromEntries(positions.map((p) => [p.key, p]));
  // Areas that overlap on the tee (e.g. Full Front and Centre Front): only one may be used.
  const [clash] = overlappingPairs([...new Set(elements.map((e) => e?.position))], positions);
  if (clash) throw badRequest(`${clash[0]} and ${clash[1]} overlap on the tee — keep your design in one of them.`);
  // prints in free places (spots): checked, and offered to the elements like one more print area each
  for (const spot of cleanSpots(elements, garment, positions)) positionByKey[spot.key] = spot;
  const cleaned = elements.map(cleanElement(positionByKey));
  return {
    garmentType: garment.key,
    color: String(color).slice(0, 60),
    size: size ? String(size) : null,
    name: String(name || "").trim().slice(0, 60) || `${garment.label} design`,
    layoutVersion: 2,
    elements: cleaned,
    players: cleanPlayers(players, cleaned, sizes),
  };
}

// Team order: the player list sent with a design → what is stored.
// Only kept when the design has a text marked as the player's name or number.
const MAX_PLAYERS = 99;
function cleanPlayers(list, elements, sizes) {
  if (!Array.isArray(list) || !list.length) return [];
  if (!elements.some((e) => e.role)) return [];
  if (list.length > MAX_PLAYERS) throw badRequest(`A team order can have at most ${MAX_PLAYERS} players`);
  return list.map((p, i) => {
    const name = String(p?.name || "").replace(/\s+/g, " ").trim().slice(0, 24);
    const number = String(p?.number || "").trim().slice(0, 4);
    const size = String(p?.size || "");
    if (!name && !number) throw badRequest(`Player ${i + 1}: add a name or a number`);
    if (!sizes.includes(size)) throw badRequest(`Player ${i + 1}: choose a size`);
    return { name, number, size };
  });
}

// A team design in the cart is always its player list: one tee per player.
export const rosterItems = (players) => {
  const count = {};
  for (const p of players || []) count[p.size] = (count[p.size] || 0) + 1;
  return Object.entries(count).map(([size, qty]) => ({ size, qty }));
};

// Puts a design's cart lines in step with its player list (only when it is already in the cart, unless `add`).
async function syncTeamCart(user, doc, { add = false } = {}) {
  const mine = user.cartItems.filter((c) => String(c.customization) === String(doc._id));
  if (!mine.length && !add) return false;
  mine.forEach((c) => user.cartItems.pull(c._id));
  for (const { size, qty } of rosterItems(doc.players)) {
    const line = await customizationLine(doc._id.toString(), qty, size, user);
    user.cartItems.push({ customization: doc._id, size: line.size, qty, price: line.unitPrice * qty });
  }
  return true;
}

const sendError = (res, err, fallback) =>
  res.status(err.status || 500).json({ message: err.message || fallback });

// Owner's design (not hidden) or a 404.
async function ownDesign(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw Object.assign(new Error("Design not found"), { status: 404 });
  const doc = await Customization.findById(req.params.id);
  if (!doc || doc.hiddenAt || String(doc.user) !== String(req.user._id)) {
    throw Object.assign(new Error("Design not found"), { status: 404 });
  }
  return doc;
}

// (14 Dec 2026) A picture's print copy (`printSrc`: the copy the print team gets) is only ever made on the IDENTEE side
// (the Studio's Sharpen, Prepare for print). A customer's save may keep one only when it is already known for that same
// picture: on this design as saved before, or on the shop tee it is a copy of. Any other is dropped — a customer could
// otherwise show a free art-library picture on the tee, have their own upload printed, and skip the picture price.
export async function keepKnownPrintCopies(elements, { before = [], fromReady = null } = {}) {
  const known = new Set();
  const add = (list) => (list || []).forEach((e) => e?.printSrc && e.src && known.add(`${e.src}\n${e.printSrc}`));
  add(before);
  if (fromReady) add(await readyPrintCopies(fromReady));
  for (const el of elements || []) {
    if (el.printSrc && !known.has(`${el.src}\n${el.printSrc}`)) {
      delete el.printSrc;
      delete el.printW;
    }
  }
  return elements;
}

// POST /api/customizations  (login required)
// Body: { garmentType, color, size, elements, name?, mockups?: { front, back, left, right } (data URLs) }
export const createCustomization = async (req, res) => {
  try {
    const fields = await cleanDesign(req.body);
    await keepKnownPrintCopies(fields.elements); // a new design has no print copies of its own yet
    const mockups = await storeMockups(req.body.mockups);
    const customization = await Customization.create({ ...fields, user: req.user._id, ...(mockups ? { mockups } : {}) });
    res.status(201).json(customization);
  } catch (err) {
    sendError(res, err, "Could not save customization");
  }
};

// PUT /api/customizations/:id  (owner) — update a saved design.
// Ordered designs are locked: the client saves a copy instead (409).
export const updateCustomization = async (req, res) => {
  try {
    const doc = await ownDesign(req);
    // a tee from the IDENTEE Wall is ordered as it is (4 Dec 2026)
    if (doc.fromWall) return res.status(403).json({ message: WALL_LOCKED, locked: "wall" });
    if (doc.orderedAt) {
      return res.status(409).json({ message: "This design has been ordered, so it can't change. Save it as a new design instead.", locked: true });
    }
    const fields = await cleanDesign(req.body);
    await keepKnownPrintCopies(fields.elements, { before: doc.elements, fromReady: doc.fromReady });
    const mockups = await storeMockups(req.body.mockups);
    const old = doc.mockups?.toObject ? doc.mockups.toObject() : doc.mockups;
    Object.assign(doc, fields);
    if (mockups) doc.mockups = mockups;
    await doc.save();
    // a team design that is in the cart: its lines follow the new player list
    if (doc.players.length) {
      const user = await User.findById(req.user._id);
      if (await syncTeamCart(user, doc)) await user.save();
    }
    res.json(doc);
    // the old pictures are tidied away after answering (the customer doesn't wait for it)
    if (mockups && old) dropMockups(old, doc._id).catch((e) => console.error("[mockups] old pictures not deleted:", e.message));
  } catch (err) {
    sendError(res, err, "Could not save the design");
  }
};

// GET /api/customizations/mine  (login) — the user's designs, newest first
export const listMyCustomizations = async (req, res) => {
  try {
    // (a Wall tee bought from someone else is not the customer's own design: it is on the Wall, 4 Dec 2026)
    const docs = await Customization.find({ user: req.user._id, hiddenAt: null, fromWall: null })
      .select("name garmentType color size mockups orderedAt createdAt updatedAt elements.position players")
      .sort({ updatedAt: -1 })
      .limit(200)
      .lean();
    res.json(
      docs.map(({ elements, players, ...d }) => ({
        ...d,
        playerCount: players?.length || 0,
        elementCount: elements?.length || 0,
        areaCount: new Set((elements || []).map((e) => e.position)).size,
      })),
    );
  } catch (err) {
    sendError(res, err, "Could not load your designs");
  }
};

// POST /api/customizations/:id/duplicate  (owner) — a new, editable copy
// Body (optional, 11 Nov 2026 — "same tee again in blue"): { color: a colour slug of this garment, again: true }.
// Another colour drops the old pictures of the tee (they show the old colour); the Design Room makes new ones on Save.
// the garment's colour for a slug or a spoken name: exact first, then a name that holds the words ("navy" = Navy Blue)
export const pickColour = (colors, asked) => {
  const want = String(asked || "").trim().toLowerCase();
  if (!want) return null;
  const low = (c) => String(c.name || "").toLowerCase();
  return (
    colors.find((c) => c.slug === want) ||
    colors.find((c) => low(c) === want) ||
    colors.find((c) => c.slug === want.replace(/\s+/g, "-")) ||
    colors.find((c) => low(c).split(/\s+/).includes(want)) ||
    colors.find((c) => want.split(/\s+/).every((w) => low(c).includes(w))) ||
    null
  );
};
export const duplicateCustomization = async (req, res) => {
  try {
    const doc = await ownDesign(req);
    if (doc.fromWall) return res.status(403).json({ message: WALL_LOCKED, locked: "wall" });
    const src = doc.toObject();
    let color = src.color;
    // the colour asked for: its slug ("navy-blue"), or its name as the customer says it ("navy", "Navy Blue")
    const asked = String(req.body?.color || req.body?.colorName || "").trim().toLowerCase();
    if (asked && asked !== src.color) {
      const garment = await GarmentType.findOne({ key: src.garmentType }).select("colors").lean();
      const found = pickColour(garment?.colors || [], asked);
      if (!found) throw badRequest("This tee doesn't come in that colour");
      color = found.slug;
    }
    const copy = await Customization.create({
      garmentType: src.garmentType,
      color,
      size: src.size,
      user: req.user._id,
      layoutVersion: src.layoutVersion,
      elements: src.elements,
      players: src.players,
      ...(color === src.color ? { mockups: src.mockups } : {}),
      name: `${src.name || "Design"} (${req.body?.again ? "again" : "copy"})`.slice(0, 60),
    });
    res.status(201).json(copy);
  } catch (err) {
    sendError(res, err, "Could not copy the design");
  }
};

// POST /api/customizations/:id/email  (owner) — "Email me my design" (11 Nov 2026): the tee's picture and a link that
// opens the design again in the Design Room, sent to the customer's own account address and nowhere else.
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const emailCustomization = async (req, res) => {
  try {
    const doc = await ownDesign(req);
    if (doc.fromWall) return res.status(403).json({ message: WALL_LOCKED, locked: "wall" });
    const to = String(req.user.email || "").trim();
    if (!isEmail(to)) throw badRequest("Your account has no email address to send it to");
    const site = await siteAddress();
    const link = `${site}/customize/${encodeURIComponent(doc.garmentType)}?design=${doc._id}`;
    const name = String(doc.name || "Your design").slice(0, 60);
    const pictures = ["front", "back"]
      .map((view) => doc.mockups?.[view])
      .filter(Boolean)
      .map((url) => (/^https?:/i.test(url) ? url : `${publicBase(req)}${url}`));
    const first = String(req.user.name || "").trim().split(/\s+/)[0];
    const text = [
      `Hi${first ? ` ${first}` : ""},`,
      "",
      `Here is your IDENTEE design "${name}", saved in your account.`,
      "",
      `Open it again: ${link}`,
      "",
      "You can change it, pick sizes and order whenever you are ready. (Sign in with this email address to open it.)",
      "",
      "IDENTEE",
    ].join("\n");
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a;max-width:560px">
<h2 style="margin:0 0 6px;color:#8A6F2E;font-size:20px">Your IDENTEE design</h2>
<p style="margin:0 0 14px">Hi${first ? ` ${esc(first)}` : ""}, here is <b>${esc(name)}</b>, saved in your account.</p>
${pictures.map((p) => `<img src="${esc(p)}" alt="Your tee" width="250" style="width:250px;max-width:48%;border-radius:12px;border:1px solid #eee;margin:0 6px 10px 0">`).join("")}
<p style="margin:14px 0 18px"><a href="${esc(link)}" style="display:inline-block;background:#141110;color:#F0D585;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">Open my design</a></p>
<p style="margin:0 0 6px;color:#555;font-size:13px">You can change it, pick sizes and order whenever you are ready. Sign in with this email address to open it.</p>
<p style="margin:0;color:#888;font-size:12px">If the button doesn’t work, copy this link:<br>${esc(link)}</p>
</div>`;
    await mailer().sendMail({ from: fromAddress(), to, subject: `Your IDENTEE design: ${name}`, text, html });
    res.json({ sent: true, to: to.replace(/^(.).*(@.*)$/, "$1…$2") });
  } catch (err) {
    if (!err.status) console.error("💥 ERROR: design email:", err?.message || err);
    sendError(res, err.status ? err : { message: "Could not send the email just now. Please try again in a minute." }, "Could not send the email");
  }
};

// DELETE /api/customizations/:id  (owner)
// Designs used in an order are only hidden (the order still needs them).
export const deleteCustomization = async (req, res) => {
  try {
    const doc = await ownDesign(req);
    // its cart lines go too (they would be blank, un-orderable rows otherwise)
    const user = await User.findById(req.user._id);
    const inCart = user.cartItems.filter((c) => String(c.customization) === String(doc._id));
    if (inCart.length) {
      inCart.forEach((c) => user.cartItems.pull(c._id));
      await user.save();
    }
    const inOrder = doc.orderedAt || (await Order.exists({ "orderItems.customization": doc._id }));
    if (inOrder) {
      doc.hiddenAt = new Date();
      await doc.save();
    } else {
      const mockups = doc.mockups?.toObject ? doc.mockups.toObject() : doc.mockups;
      await doc.deleteOne();
      await dropMockups(mockups, doc._id);
    }
    res.json({ message: "Deleted", removedFromCart: inCart.length });
  } catch (err) {
    sendError(res, err, "Could not delete the design");
  }
};

// GET /api/customizations/:id  (owner or admin)
export const getCustomizationById = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Customization not found" });
    }
    const customization = await Customization.findById(req.params.id);
    const allowed =
      customization &&
      (req.user.isAdmin || String(customization.user) === String(req.user._id));
    if (!allowed) return res.status(404).json({ message: "Customization not found" });
    // a Wall tee: its buyer sees where it prints, never its pictures or print files (the team sees everything)
    if (customization.fromWall && !req.user.isAdmin) return res.json(lockedView(customization));
    // a copy of a Shop your IDENTEE tee: its own pictures, which the design room leaves out of the picture add-on
    res.json({ ...customization.toJSON(), readyPictures: await readyPictures(customization.fromReady) });
  } catch (err) {
    res.status(500).json({ message: err.message || "Could not fetch customization" });
  }
};

/* ---------- cart: designs in the customer's cart ---------- */

// Cart in the same shape GET /api/users/cart returns.
async function cartOf(userId) {
  const user = await User.findById(userId)
    // (14 Dec 2026) with stock per size, as GET /api/users/cart now sends (the cart page's + cap needs it)
    .populate("cartItems.product", "brandname images price productdetails.stockBySize")
    .populate("cartItems.customization", "name garmentType color size mockups orderedAt players fromReady fromWall");
  return user.cartItems;
}

// POST /api/customizations/:id/cart  (owner)
// Body: { items: [{ size, qty }] } — one design in any mix of sizes.
// A size already in the cart for this design gets the quantity added.
// A team design ignores the body: it goes in as its player list (one tee per player).
export const addDesignToCart = async (req, res) => {
  try {
    const doc = await ownDesign(req);
    if (doc.players.length) {
      const team = await User.findById(req.user._id);
      await syncTeamCart(team, doc, { add: true });
      await team.save();
      return res.status(201).json({ cartItems: await cartOf(req.user._id), team: doc.players.length });
    }
    const items = (Array.isArray(req.body.items) ? req.body.items : [])
      .map((i) => ({ size: String(i?.size || ""), qty: Math.floor(Number(i?.qty)) }))
      .filter((i) => i.size && i.qty > 0);
    if (!items.length) return res.status(400).json({ message: "Choose at least one size and quantity" });

    const user = await User.findById(req.user._id);
    for (const { size, qty } of items) {
      // validates the garment, size and owner, and prices the design (base + art)
      const line = await customizationLine(doc._id.toString(), qty, size, req.user);
      const existing = user.cartItems.find((c) => String(c.customization) === String(doc._id) && c.size === line.size);
      if (existing) {
        existing.qty = Math.min(99, existing.qty + qty);
        existing.price = line.unitPrice * existing.qty;
      } else {
        user.cartItems.push({ customization: doc._id, size: line.size, qty: Math.min(99, qty), price: line.unitPrice * Math.min(99, qty) });
      }
    }
    await user.save();
    res.status(201).json({ cartItems: await cartOf(req.user._id) });
    // a Wall tee: its maker is told (once per customer) — after answering, and never in the customer's way
    if (doc.fromWall) tellCart(doc, req.user._id).catch((e) => console.error("[wall] the maker could not be told about a cart:", e.message));
  } catch (err) {
    sendError(res, err, "Could not add the design to your cart");
  }
};

// PUT /api/customizations/cart/:cartItemId  { qty }  — 0 removes the line
export const setDesignCartQty = async (req, res) => {
  try {
    const qty = Math.floor(Number(req.body.qty));
    if (!Number.isFinite(qty) || qty < 0 || qty > 99) return res.status(400).json({ message: "Quantity must be 0 to 99" });
    const user = await User.findById(req.user._id);
    const item = user.cartItems.id(req.params.cartItemId);
    if (!item || !item.customization) return res.status(404).json({ message: "Cart item not found" });
    const design = await Customization.findById(item.customization).select("players").lean();
    if (design?.players?.length) {
      // a team design: every tee belongs to a player, so it is removed whole or changed in the design
      if (qty !== 0) return res.status(400).json({ message: "This is a team order. Open the design to add or remove players." });
      user.cartItems.filter((c) => String(c.customization) === String(item.customization)).forEach((c) => user.cartItems.pull(c._id));
    } else if (qty === 0) {
      user.cartItems.pull(item._id);
    } else {
      const line = await customizationLine(item.customization.toString(), qty, item.size, req.user);
      item.qty = qty;
      item.price = line.unitPrice * qty;
    }
    await user.save();
    res.json({ cartItems: await cartOf(req.user._id) });
  } catch (err) {
    sendError(res, err, "Could not update your cart");
  }
};

// GET /api/customizations/admin/order/:orderId  (admin)
// Everything the print team needs for the custom designs in one order:
// each design's elements, the garment colour, the sizes × quantities
// ordered and the real print size (cm) of every used print area for each
// ordered size group. The admin's browser turns this into 300-DPI PNGs
// with the same drawing code as the Design Room (studio/printFiles.js).
export const getOrderPrintPack = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ message: "Order not found" });
    const order = await Order.findById(req.params.orderId).populate("user", "name email").lean();
    if (!order) return res.status(404).json({ message: "Order not found" });
    res.json(await printPackOf(order));
  } catch (err) {
    res.status(500).json({ message: err.message || "Could not load the print files" });
  }
};

// The print data of one order (lean, user populated) — shared by one order's print files and the day's print sheets.
async function printPackOf(order) {
  const ids = [...new Set(order.orderItems.filter((i) => i.customization).map((i) => String(i.customization)))];
  const docs = await Customization.find({ _id: { $in: ids } }).lean();
  const garments = await GarmentType.find({ key: { $in: [...new Set(docs.map((d) => d.garmentType))] } }).lean();

  const designs = ids.map((id) => {
    const doc = docs.find((d) => String(d._id) === id);
    if (!doc) return { _id: id, missing: true };
    const garment = garments.find((g) => g.key === doc.garmentType) || null;
    const lines = order.orderItems
      .filter((i) => String(i.customization) === id)
      .map((i) => ({ size: i.size, qty: i.qty }));
    return designPrintData(doc, garment, lines);
  });
  // (7 Dec 2026) an IDENTEE Wall tee: its post and maker, and the 4K print files the maker still has to send
  const wallIds = [...new Set(docs.filter((d) => d.fromWall).map((d) => String(d.fromWall)))];
  if (wallIds.length) {
    const posts = await WallPost.find({ _id: { $in: wallIds } }).select("title user prints filesAskedAt filesAsks filesInAt").populate("user", "name email phone").lean();
    for (const d of designs) {
      const doc = docs.find((x) => String(x._id) === d._id);
      const post = doc?.fromWall && posts.find((p) => String(p._id) === String(doc.fromWall));
      if (!doc?.fromWall) continue;
      d.wall = post
        ? { post: String(post._id), title: post.title, maker: post.user ? { name: post.user.name || "", contact: post.user.email || post.user.phone || "" } : null, askedAt: post.filesAskedAt || null, asks: post.filesAsks || 0, inAt: post.filesInAt || null, waiting: (doc.elements || []).filter((e) => e.waitFile).length }
        : { post: String(doc.fromWall), title: "", maker: null, gone: true, waiting: (doc.elements || []).filter((e) => e.waitFile).length };
    }
  }

  return {
    order: {
      _id: order._id,
      number: order.invoiceNumber || String(order._id).slice(-8).toUpperCase(),
      createdAt: order.createdAt,
      status: order.orderStatus,
      customer: order.user?.name || "",
      isTest: !!order.isTest,
      isPaid: !!order.isPaid,
      paidAt: order.paidAt || null,
      note: order.printNote || "",
      // the day it has to leave the workshop (the Shipping policy's making time: 4 working days, a team order 7)
      shipBy: shipByOf(order.paidAt || order.createdAt, designs.some((d) => d.players?.length) ? 7 : 4),
    },
    designs,
  };
}

// start date + n working days (Sundays off) -> a date only, e.g. "2026-11-12"
export function shipByOf(start, n) {
  const d = new Date(start || Date.now());
  if (Number.isNaN(+d)) return null;
  // count in India's time, so an order paid late in the evening counts from the right day
  const ist = new Date(+d + 330 * 60 * 1000);
  let left = n;
  while (left > 0) {
    ist.setUTCDate(ist.getUTCDate() + 1);
    if (ist.getUTCDay() !== 0) left--;
  }
  return ist.toISOString().slice(0, 10);
}

// The print data of one design (a Customization, or a Studio tee shaped like one) printed in these sizes
// (lines = [{ size, qty }]): the garment colour, and the real print size of every used area for each size group.
export function designPrintData(doc, garment, lines) {
  const colour = garment?.colors?.find((c) => c.slug === doc.color);
  // every catalog area with a size (also one switched off after the order)
  const catalog = catalogForGarment(garment).filter((a) => a.cmBySize);
  const used = [...new Set(doc.elements.map((e) => e.position).filter(Boolean))];
  // team order: the players, numbered in the customer's order
  const players = (doc.players || []).map((p, n) => ({ n: n + 1, name: p.name, number: p.number, size: p.size }));
  // where an area sits on the garment: its own placement rule, and the name of its side's main area
  // (placements are given relative to that one — see data/printPositions.js)
  const where = (a) => (a ? { main: !!a.main, place: a.place || null, collarCm: a.collarCm || null, mainLabel: catalog.find((c) => c.side === a.side && c.main)?.label || null } : {});
  // a print in a free place (a spot) goes to the print team like a print area of its own: its page is its size for
  // each size group, collarCm its top below the collar seam per size (sleeves: below the sleeve's top seam) and
  // placeBySize its place across, so the job card's TOP / SIDE are the spot's own (studio/printFiles.js artworkSpot)
  let spotCtx = null;
  const spotArea = (key) => {
    const box = isSpotKey(key) ? doc.elements.find((e) => e.position === key && e.spot?.key === key)?.spot : null;
    if (!box) return null;
    spotCtx ||= { offered: positionsForGarment(garment).positions, maxPrint: maxPrintBySize(garment) };
    return spotPosition(box, garment, { preset: box.from ? spotCtx.offered.find((p) => p.key === box.from) || null : null, maxPrint: spotCtx.maxPrint });
  };
  const spotFields = (a) => (a?.spot ? { spot: true, placeBySize: a.placeBySize } : {});
  const areas = used.map((key) => {
    const a = catalog.find((c) => c.key === key) || spotArea(key);
    const files = [];
    // an area with the player's name or number: one print file per player
    if (a && players.length && doc.elements.some((e) => e.position === key && e.role)) {
      for (const p of players) {
        files.push({ group: `player-${p.n}`, sizes: [p.size], cm: a.cmBySize[String(p.size).toUpperCase()] || a.cmBySize.L, player: p });
      }
      return { key, label: a.label, side: a.side || null, files, perPlayer: true, ...where(a), ...spotFields(a) };
    }
    // one print file per print size among the ordered sizes (same cm → same file)
    for (const l of a ? lines : []) {
      const cm = a.cmBySize[String(l.size).toUpperCase()] || a.cmBySize.L;
      const id = cm.join("x");
      const f = files.find((x) => x.group === id);
      if (f) {
        if (!f.sizes.includes(l.size)) f.sizes.push(l.size);
      } else files.push({ group: id, sizes: [l.size], cm });
    }
    return { key, label: a?.label || key, side: a?.side || null, files, ...where(a), ...spotFields(a) };
  });
  return {
    _id: String(doc._id),
    name: doc.name || "",
    layoutVersion: doc.layoutVersion,
    garment: { key: doc.garmentType, label: garment?.label || doc.garmentType },
    colour: { slug: doc.color, name: colour?.name || doc.color, hex: colour?.hex || null },
    mockups: doc.mockups || {},
    elements: doc.elements,
    lines,
    players,
    // the order must hold exactly one tee per player
    playersMatch: !players.length || rosterItems(players).every((r) => lines.filter((l) => l.size === r.size).reduce((n, l) => n + l.qty, 0) === r.qty) && lines.reduce((n, l) => n + l.qty, 0) === players.length,
    areas,
  };
}

/* ---------- the day's print sheets (Admin → Orders → Print sheets) ----------
   The print team prints on 58 × 100 cm sheets, a whole day's orders at once. The admin's browser lays out
   every print of the day's custom-design orders on the sheets (studio/printSheets.js); this sends the data. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// a calendar day in India (orders are placed in IST)
const dayRange = (day) => {
  const start = new Date(`${day}T00:00:00+05:30`);
  return [start, new Date(start.getTime() + 24 * 3600 * 1000)];
};

// GET /api/customizations/admin/print-day/:day   (admin) — day = YYYY-MM-DD
export const getPrintDay = async (req, res) => {
  try {
    const { day } = req.params;
    if (!DAY.test(day) || Number.isNaN(dayRange(day)[0].getTime())) return res.status(400).json({ message: "Pick a date" });
    const [from, to] = dayRange(day);
    const orders = await Order.find({
      createdAt: { $gte: from, $lt: to },
      orderStatus: { $ne: "CANCELLED" },
      ...LIVE_ORDERS,
      "orderItems.customization": { $ne: null },
    })
      .sort({ createdAt: 1 })
      .populate("user", "name email")
      .lean();
    const packs = [];
    for (const o of orders) packs.push(await printPackOf(o));
    const done = await PrintSheetDay.findOne({ day }).lean();
    res.json({ day, packs, downloads: done?.downloads || [] });
  } catch (err) {
    res.status(500).json({ message: err.message || "Could not load the day's orders" });
  }
};

// POST /api/customizations/admin/print-day/:day/downloaded   (admin) { sheets, orders, pieces }
// Remembers that the day's sheets were downloaded, so the page can say so (and nobody prints a day twice by mistake).
export const markPrintDayDownloaded = async (req, res) => {
  try {
    const { day } = req.params;
    if (!DAY.test(day)) return res.status(400).json({ message: "Pick a date" });
    const n = (v) => Math.max(0, Math.min(10000, Math.floor(Number(v) || 0)));
    const entry = { at: new Date(), by: req.user._id, byName: req.user.name || "", sheets: n(req.body.sheets), orders: n(req.body.orders), pieces: n(req.body.pieces) };
    const doc = await PrintSheetDay.findOneAndUpdate({ day }, { $push: { downloads: { $each: [entry], $slice: -20 } } }, { upsert: true, new: true }).lean();
    res.json({ day, downloads: doc.downloads });
  } catch (err) {
    res.status(500).json({ message: err.message || "Could not save that" });
  }
};
