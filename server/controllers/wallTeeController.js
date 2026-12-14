// IDENTEE Wall tees (4 Dec 2026) — the owner: "the uploaders can only upload the mock t-shirts with their designs. Like
// they send all the designs needed for printing to us but for other users only the t-shirt mock up with the designs
// shown. The other user cannot make any changes, they can only change the sizes and they can order or add to cart."
//
// A maker posts a finished tee, one of two ways:
//   - from My designs (a tee made in Create your IDENTEE): its pictures are the Design Room's;
//   - their own tee: pictures of the tee (front, back, sleeves) and where each side prints.
// (7 Dec 2026, the owner: "dont ask [for 4K pictures]. Ask only the t-shirt mockup. When any user ordered the t-shirt
// we'll get the 4k picture … Because we want to store all designs it requires more space") No print file is sent with
// the post. When the tee is first ordered the maker is asked (wallSales.js) for the 4K print file of each print — a My
// designs picture only when it is under 4K — and sends them on My Wall (sendTeeFiles); they are then kept for every
// later order. The admin's print files wait for them (an own tee has nothing to print until they come).
// The post keeps its own locked copy of the tee (post.design). Everyone else sees only the pictures; a buyer gets a copy
// of the locked tee (fromWall), picks sizes, and adds it to the cart or buys it. The print files reach only the team.
// The maker is emailed when someone puts it in a cart (once per customer) and when it is ordered: services/wallSales.js.
import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import sharp from "sharp";
import Customization from "../models/customizationModel.js";
import GarmentType from "../models/garmentTypeModel.js";
import WallPost from "../models/wallPostModel.js";
import { SIZES, positionsForGarment } from "../data/printPositions.js";
import { aiDesignAddOn, hasPaidPicture } from "../utils/aiPricing.js";
import { localFilePath, uploadFile } from "../utils/imageStorage.js";
import { createNotification } from "./notificationController.js";
import { cleanDesign } from "./customizationController.js";
import { FOUR_K, OWN_SIDES, SLEEVE_SIDES, WALL_LIMITS, cleanTags, cleanText, cleanTitle, fitPrint, fourKCheck, ownWallFile, publicName, sameShape, shownPost, sizeCheck } from "../services/wall.js";

const isId = (v) => mongoose.isValidObjectId(v);
const fail = (res, status, message) => {
  res.status(status);
  throw new Error(message);
};
const DAY_MS = 24 * 60 * 60 * 1000;

// the size of a stored picture, as it looks (a phone photo's own turn applied); null when it can't be read
export async function pictureSize(url) {
  try {
    const file = localFilePath(url);
    let meta;
    if (file) meta = await sharp(file, { limitInputPixels: false }).metadata();
    else if (/^https?:\/\//.test(String(url))) {
      const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) return null;
      meta = await sharp(Buffer.from(await r.arrayBuffer()), { limitInputPixels: false }).metadata();
    } else return null;
    const turned = (meta.orientation || 1) >= 5;
    return { width: turned ? meta.height : meta.width, height: turned ? meta.width : meta.height };
  } catch {
    return null;
  }
}

/* ---------- a file for a tee ---------- */
// (14 Dec 2026) the picture kinds a Wall file may be (as the picture reader names them) and the type it is kept as
export const WALL_FORMATS = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
// @desc   Send one file for a Wall tee: a 4K print file (kind=print, kept private) or a picture of the tee (kind=mockup)
// @route  POST /api/wall/files?kind=print|mockup   multipart: file
// @access Private
export const uploadWallFile = asyncHandler(async (req, res) => {
  const kind = req.query.kind === "mockup" ? "mockup" : "print";
  if (!req.file?.buffer) fail(res, 400, "Choose a file.");
  let meta;
  try {
    meta = await sharp(req.file.buffer, { limitInputPixels: false }).metadata();
  } catch {
    fail(res, 400, "This file can't be opened. Please choose a PNG, JPG or WebP picture.");
  }
  // (14 Dec 2026) only a real PNG, JPG or WebP picture is kept, stored with the ending of what it really is. The
  // picture reader also opens SVG drawings (which can carry scripts) and other kinds, and the file was stored under
  // the type the browser claimed — an SVG or a "video" could be kept in the customer's Wall folder.
  const mimetype = WALL_FORMATS[meta.format];
  if (!mimetype) fail(res, 400, "Please choose a PNG, JPG or WebP picture.");
  const turned = (meta.orientation || 1) >= 5;
  const width = turned ? meta.height : meta.width;
  const height = turned ? meta.width : meta.height;
  const check = kind === "print" ? fourKCheck(width, height) : sizeCheck(width, height);
  if (!check.ok) fail(res, 400, check.why);
  const folder = `${kind === "print" ? "wall-print" : "wall"}/${req.user._id}`;
  const { url } = await uploadFile(req.file.buffer, mimetype, folder);
  req.file.buffer = undefined;
  res.status(201).json({ url, width, height, kind, alpha: Boolean(meta.hasAlpha) });
});

/* ---------- a My designs tee: is it ready to post? ---------- */
// the maker's own saved design, as it can be posted (or the words why it can't)
async function ownSavedDesign(req, res, id) {
  const doc = isId(id) ? await Customization.findOne({ _id: id, user: req.user._id, hiddenAt: null }).lean() : null;
  if (!doc || doc.fromWall || doc.wallSource) fail(res, 404, "That design is not in your My designs.");
  if (doc.players?.length) fail(res, 400, "Team designs (a name and number on each tee) can't be posted on the Wall.");
  if (!doc.mockups?.front && !doc.mockups?.back) fail(res, 400, "This design has no tee pictures yet. Open it in the Design Room and save it once, then post it.");
  return doc;
}
// each picture on a design with its size (the bigger of the picture and its print copy) and whether it is 4K
async function picturesOf(doc) {
  const out = [];
  for (const [index, el] of (doc.elements || []).entries()) {
    if (el.type !== "image" || !el.src) continue;
    const [own, copy] = await Promise.all([pictureSize(el.src), el.printSrc ? pictureSize(el.printSrc) : null]);
    const best = copy && own && Math.max(copy.width, copy.height) > Math.max(own.width, own.height) ? copy : own;
    out.push({ index, url: el.src, side: el.side || "front", position: el.position || "", place: el.spot?.label || "", width: best?.width || 0, height: best?.height || 0, srcWidth: own?.width || 0, srcHeight: own?.height || 0, fourK: Boolean(best && Math.max(best.width, best.height) >= FOUR_K) });
  }
  return out;
}

// @desc   A My designs tee before it is posted: its pictures, and which pictures still need a 4K print file
// @route  GET /api/wall/designs/:id
// @access Private (the design's owner)
export const checkDesign = asyncHandler(async (req, res) => {
  const doc = await ownSavedDesign(req, res, req.params.id);
  const pictures = await picturesOf(doc);
  const words = (doc.elements || []).filter((e) => e.type === "text").length;
  const posted = await WallPost.findOne({ user: req.user._id, source: doc._id, status: { $ne: "rejected" } }).select("_id status").lean();
  res.json({ id: String(doc._id), name: doc.name || "", garmentType: doc.garmentType, color: doc.color, mockups: doc.mockups, pictures, words, fourK: FOUR_K, posted: posted ? { id: String(posted._id), status: posted.status } : null });
});

/* ---------- posting a tee ---------- */
// a print file sent by this maker, 4K, read from the server (never the size the page says)
async function checkedPrint(res, url, userId) {
  if (!ownWallFile(url, userId, "wall-print")) fail(res, 400, "A print file is missing. Please send it again.");
  const size = await pictureSize(url);
  const check = fourKCheck(size?.width, size?.height);
  if (!check.ok) fail(res, 400, check.why);
  return size;
}

// the tee from My designs: its elements and pictures, and the print list for the team. (7 Dec 2026) Nothing more is
// asked when it is posted: a picture under 4K is marked, and its 4K print file is asked for when the tee is ordered.
async function teeFromDesign(req, res) {
  const doc = await ownSavedDesign(req, res, req.body.design);
  if (await WallPost.exists({ user: req.user._id, source: doc._id, status: { $ne: "rejected" } })) fail(res, 409, "You already posted this design. Change it in the Design Room and save it as a new design to post it again.");
  const pictures = await picturesOf(doc);
  const elements = (doc.elements || []).map((e) => ({ ...e }));
  const prints = [];
  const waits = {};
  for (const pic of pictures) {
    const el = elements[pic.index];
    if (pic.fourK) prints.push({ side: pic.side, position: pic.position, url: el.printSrc && pic.width !== pic.srcWidth ? el.printSrc : el.src, width: pic.width, height: pic.height, sent: false, index: pic.index });
    else {
      prints.push({ side: pic.side, position: pic.position, url: "", width: pic.srcWidth, height: pic.srcHeight, sent: false, index: pic.index, wait: "bigger" });
      waits[pic.index] = "bigger";
    }
  }
  for (const el of elements) delete el._id;
  const mockups = Object.fromEntries(["front", "back", "left", "right"].filter((s) => doc.mockups?.[s]).map((s) => [s, doc.mockups[s]]));
  return { from: "design", source: doc._id, garmentType: doc.garmentType, color: doc.color, size: doc.size || "M", elements, mockups, prints, waits };
}

// the maker's own tee: a picture of each side and where it prints. (7 Dec 2026) No print file when it is posted: the
// 4K print files are asked for when the tee is ordered (until then its print places hold no picture).
async function teeFromOwn(req, res) {
  const garment = await GarmentType.findOne({ key: String(req.body.garmentType || ""), isActive: true }).lean();
  if (!garment) fail(res, 400, "Choose the tee style.");
  const colour = (garment.colors || []).find((c) => c.slug === String(req.body.color || "") && !c.shopOnly);
  if (!colour) fail(res, 400, "Choose the tee colour.");
  const positions = positionsForGarment(garment).positions;
  const sides = (Array.isArray(req.body.sides) ? req.body.sides : []).slice(0, OWN_SIDES.length);
  const mockups = {};
  const elements = [];
  const prints = [];
  const waits = {};
  const seen = new Set();
  for (const s of sides) {
    const side = String(s?.side || "");
    if (!OWN_SIDES.includes(side) || seen.has(side)) continue;
    seen.add(side);
    const sleeve = SLEEVE_SIDES.includes(side);
    const word = sleeve ? `${side} sleeve` : side;
    // a side prints when its place is chosen (a sleeve: ticked, its one place picked for the maker)
    if (!s.position) continue;
    // a sleeve's picture is optional; front and back always show theirs
    const withPicture = !sleeve || Boolean(s.mockup);
    if (withPicture && !ownWallFile(s.mockup, req.user._id, "wall")) fail(res, 400, `Add a picture of the tee's ${word}.`);
    const pos = positions.find((p) => p.key === String(s.position || "") && p.side === side);
    if (!pos) fail(res, 400, `Choose where the ${word} print goes.`);
    if (withPicture) {
      const mock = await pictureSize(s.mockup);
      const fits = sizeCheck(mock?.width, mock?.height);
      if (!fits.ok) fail(res, 400, fits.why);
      mockups[side] = s.mockup;
    }
    const cm = pos.cmBySize?.M || pos.cmBySize?.L;
    // the whole print area for now; fitted to the print file's own shape when it comes (sendTeeFiles)
    waits[elements.length] = "own";
    prints.push({ side, position: pos.key, url: "", width: 0, height: 0, sent: false, index: elements.length, wait: "own" });
    elements.push({ type: "image", src: "", position: pos.key, side, ...fitPrint(cm, cm ? cm[0] / cm[1] : 1), rotation: 0, zIndex: elements.length + 1 });
  }
  if (!elements.length) fail(res, 400, "Add at least one side: a picture of the tee and where it prints.");
  // (sleeves only, without their pictures: nothing would show the tee)
  if (!Object.keys(mockups).length) fail(res, 400, "Add a picture of the tee's front or back, so others can see it.");
  // (the saved-design checks want a picture address on every picture: one of the tee's own pictures stands in, and is
  // taken off again before the tee is kept — nothing prints from it)
  const stand = mockups.front || mockups.back || Object.values(mockups)[0];
  for (const el of elements) el.src = stand;
  return { from: "own", garmentType: garment.key, color: colour.slug, size: "M", elements, mockups, prints, waits };
}

// @desc   Post a tee to the Wall (it waits for the admin before others see it)
// @route  POST /api/wall/posts   JSON: { title, about?, tags?, agree, from: "design", design, prints: { <picture index>: url } }
//                                    | { title, about?, tags?, agree, from: "own", garmentType, color, sides: [{ side, mockup, print, position }] }
// @access Private
export const createTeePost = asyncHandler(async (req, res) => {
  const title = cleanTitle(req.body.title);
  if (title.length < 3) fail(res, 400, "Give your tee a title (at least 3 letters).");
  if (![true, "true", "1", "yes", "on"].includes(req.body.agree)) fail(res, 400, "Tick the box to let others order this tee.");
  const since = new Date(Date.now() - DAY_MS);
  if ((await WallPost.countDocuments({ user: req.user._id, createdAt: { $gte: since } })) >= WALL_LIMITS.postsPerDay) fail(res, 429, `You can post ${WALL_LIMITS.postsPerDay} tees a day. Post more tomorrow.`);

  const tee = req.body.from === "own" ? await teeFromOwn(req, res) : await teeFromDesign(req, res);
  // the post's own locked copy, checked like any saved design (garment, places, sizes)
  let fields;
  try {
    fields = await cleanDesign({ garmentType: tee.garmentType, color: tee.color, size: tee.size, name: title.slice(0, 60), elements: tee.elements });
  } catch (err) {
    fail(res, err.status || 400, err.message || "This tee can't be posted.");
  }
  // (7 Dec 2026) the pictures whose 4K print file the maker sends when the tee is ordered: marked, and a picture of the
  // maker's own tee holds no picture until then (only its print place)
  for (const [i, kind] of Object.entries(tee.waits || {})) {
    const el = fields.elements[Number(i)];
    if (!el) continue;
    el.waitFile = kind;
    if (kind === "own") delete el.src;
  }
  // the place names, so the maker is told which print each file is for
  const places = positionsForGarment(await GarmentType.findOne({ key: fields.garmentType }).lean()).positions;
  for (const p of tee.prints) {
    const el = fields.elements[p.index];
    p.place = el?.spot?.label || places.find((x) => x.key === p.position)?.label || "";
    if (p.wait === "bigger") p.pic = el?.src || "";
  }
  const image = tee.mockups.front || tee.mockups.back || Object.values(tee.mockups)[0];
  const size = await pictureSize(image);
  const postId = new mongoose.Types.ObjectId();
  const copy = await Customization.create({ ...fields, players: [], user: req.user._id, mockups: tee.mockups, fromWall: postId, wallSource: true, hiddenAt: new Date() });
  const post = await WallPost.create({
    _id: postId,
    user: req.user._id,
    kind: "tee",
    from: tee.from,
    ...(tee.source ? { source: tee.source } : {}),
    design: copy._id,
    garmentType: fields.garmentType,
    color: fields.color,
    mockups: tee.mockups,
    prints: tee.prints,
    image,
    width: size?.width || 0,
    height: size?.height || 0,
    title,
    about: cleanText(req.body.about),
    tags: cleanTags(req.body.tags),
    status: "waiting",
  });
  await createNotification({ type: "NEW_WALL_POST", title: "New tee on the Wall", message: `${publicName(req.user)} posted “${title}” — it waits for your approval.`, link: "/admin/wall" });
  res.status(201).json({ post: shownPost(post.toObject(), { author: req.user, mine: true }) });
});

/* ---------- the 4K print files, sent after the tee is ordered (7 Dec 2026) ---------- */
// One file's change on a tee's picture: a My designs picture keeps itself and prints from the 4K file (printSrc); the
// maker's own tee gets its picture, fitted to the file's own shape in its print area.
function fileChange(wait, el, url, size, positions) {
  if (wait === "bigger") return { printSrc: url };
  const pos = positions.find((x) => x.key === el.position);
  const cm = el.spot ? null : pos?.cmBySize?.M || pos?.cmBySize?.L;
  return { src: url, ...(cm ? fitPrint(cm, size.width / size.height) : {}) };
}

/**
 * Puts the files on the post's own locked tee and on every buyer's copy of it (ordered or still in a cart), so the
 * orders waiting for them can be printed and later orders have them already. A picture the admin already prepared for
 * print on an order (with the enlarger, not waiting for the maker) keeps that.
 * done: [{ index, wait, url, size }]
 */
export async function putTeeFiles(postId, done, positions) {
  const copies = await Customization.find({ fromWall: postId }).select("elements").lean();
  const writes = [];
  for (const doc of copies) {
    const $set = {};
    const $unset = {};
    for (const d of done) {
      const el = doc.elements?.[d.index];
      if (!el || el.waitFile !== d.wait) continue;
      $unset[`elements.${d.index}.waitFile`] = "";
      if (d.wait === "bigger" && el.printFile?.key) continue;
      for (const [k, v] of Object.entries(fileChange(d.wait, el, d.url, d.size, positions))) $set[`elements.${d.index}.${k}`] = v;
      if (d.wait === "bigger") $unset[`elements.${d.index}.aiCopyOff`] = "";
    }
    if (Object.keys($unset).length) writes.push({ updateOne: { filter: { _id: doc._id }, update: { ...(Object.keys($set).length ? { $set } : {}), $unset } } });
  }
  if (writes.length) await Customization.bulkWrite(writes, { ordered: false });
  return writes.length;
}

// @desc   The maker sends the 4K print files a tee needs (asked for when it was ordered); one or all at a time
// @route  POST /api/wall/posts/:id/files   JSON: { files: { <picture index>: url } } — each sent first to /api/wall/files?kind=print
// @access Private (the tee's maker)
export const sendTeeFiles = asyncHandler(async (req, res) => {
  const post = isId(req.params.id) ? await WallPost.findOne({ _id: req.params.id, user: req.user._id, kind: "tee" }) : null;
  if (!post) fail(res, 404, "That tee is not one of yours.");
  const waiting = (post.prints || []).filter((p) => p.wait);
  if (!waiting.length) fail(res, 400, "All the print files for this tee are in. Thank you!");
  if (!post.filesAskedAt) fail(res, 400, "We ask for this tee’s 4K print files when someone orders it — there is nothing to send yet.");
  const sent = req.body.files && typeof req.body.files === "object" ? req.body.files : {};
  const source = post.design ? await Customization.findById(post.design).select("elements").lean() : null;
  if (!source) fail(res, 404, "This tee can't be found. Please write to us.");
  const garment = await GarmentType.findOne({ key: post.garmentType }).lean();
  const positions = garment ? positionsForGarment(garment).positions : [];
  const done = [];
  for (const p of waiting) {
    const url = String(sent[p.index] ?? "").trim();
    if (!url) continue;
    const word = `${p.side === "left" || p.side === "right" ? `${p.side} sleeve` : p.side}${p.place ? ` (${p.place})` : ""}`;
    const size = await checkedPrint(res, url, req.user._id);
    const el = source.elements?.[p.index];
    if (!el) fail(res, 400, "This tee has changed. Please write to us.");
    if (p.wait === "bigger") {
      const small = await pictureSize(el.src);
      if (small && !sameShape(size.width, size.height, small.width, small.height)) fail(res, 400, `The print file for the ${word} is a different shape (${size.width} × ${size.height}) from the picture on the tee (${small.width} × ${small.height}). Send the same picture, only bigger.`);
    }
    done.push({ index: p.index, wait: p.wait, url, size });
  }
  if (!done.length) fail(res, 400, "Choose a 4K print file first.");
  await putTeeFiles(post._id, done, positions);
  for (const d of done) {
    const p = post.prints.find((x) => x.index === d.index && x.wait);
    Object.assign(p, { url: d.url, width: d.size.width, height: d.size.height, sent: true, wait: undefined });
  }
  post.markModified("prints");
  const left = post.prints.filter((p) => p.wait).length;
  if (!left) post.filesInAt = new Date();
  await post.save();
  if (!left) await createNotification({ type: "WALL_PRINT_FILES", title: "Wall print files are in", message: `${publicName(req.user)} sent the 4K print file${done.length === 1 ? "" : "s"} for “${post.title}”. Its orders can be printed now.`, link: "/admin/orders" }).catch(() => {});
  res.json({ post: shownPost(post.toObject(), { author: req.user, mine: true }), left });
});

/* ---------- buying a tee ---------- */
/** What a buyer sees to order a tee: its style, colour, price, sizes and size chart (never its print files). */
export async function teeShop(post) {
  if (post?.kind !== "tee" || !post.design) return null;
  const [garment, design] = await Promise.all([GarmentType.findOne({ key: post.garmentType }).lean(), Customization.findById(post.design).select("elements").lean()]);
  if (!garment || !design) return { open: false };
  const colour = (garment.colors || []).find((c) => c.slug === post.color);
  const addOn = (await hasPaidPicture(design.elements)) ? await aiDesignAddOn() : 0;
  return {
    open: Boolean(garment.isActive),
    garment: { key: garment.key, label: garment.label, fit: garment.fit || "regular" },
    colour: colour ? { slug: colour.slug, name: colour.name, hex: colour.hex } : { slug: post.color, name: post.color, hex: "#888" },
    price: Math.round(((garment.basePrice || 0) + addOn) * 100) / 100,
    comparePrice: garment.comparePrice > 0 ? Math.round((garment.comparePrice + addOn) * 100) / 100 : 0,
    sizes: garment.sizes?.length ? garment.sizes : SIZES,
    sizeChart: garment.sizeChart || [],
  };
}

// @desc   "Add to cart" / "Buy now" on a Wall tee: the buyer's own copy of the locked tee (made once, used again until
//          it is ordered). The client then adds it to the cart, or opens Buy now, with the sizes picked.
// @route  POST /api/wall/posts/:id/copy
// @access Private
export const copyTee = asyncHandler(async (req, res) => {
  const post = isId(req.params.id) ? await WallPost.findById(req.params.id).lean() : null;
  const own = post && String(post.user) === String(req.user._id);
  if (!post || post.kind !== "tee" || (post.status !== "approved" && !req.user.isAdmin && !own)) fail(res, 404, "That tee is not on the Wall.");
  if (post.status !== "approved") fail(res, 400, "This tee can be ordered once our team has approved it.");
  const source = post.design ? await Customization.findById(post.design).lean() : null;
  if (!source) fail(res, 404, "That tee is not on the Wall.");
  const mine = await Customization.findOne({ user: req.user._id, fromWall: post._id, wallSource: { $ne: true }, orderedAt: null, hiddenAt: null }).sort({ updatedAt: -1 }).select("_id garmentType").lean();
  if (mine) return res.json({ customizationId: mine._id, garmentType: mine.garmentType });
  const copy = await Customization.create({
    garmentType: source.garmentType,
    color: source.color,
    size: source.size || "M",
    user: req.user._id,
    layoutVersion: 2,
    elements: source.elements.map(({ _id, ...e }) => e),
    mockups: source.mockups,
    name: String(post.title || "Wall tee").slice(0, 60),
    fromWall: post._id,
  });
  res.status(201).json({ customizationId: copy._id, garmentType: copy.garmentType });
});
