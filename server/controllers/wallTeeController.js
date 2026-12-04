// IDENTEE Wall tees (4 Dec 2026) — the owner: "the uploaders can only upload the mock t-shirts with their designs. Like
// they send all the designs needed for printing to us but for other users only the t-shirt mock up with the designs
// shown. The other user cannot make any changes, they can only change the sizes and they can order or add to cart."
//
// A maker posts a finished tee, one of two ways:
//   - from My designs (a tee made in Create your IDENTEE): its pictures are the Design Room's; every picture on it must
//     be 4K — a smaller one is replaced, for printing only, by a 4K print file the maker sends (the same shape);
//   - their own tee: pictures of the tee (front, back) and, for each side, a 4K print file and where it prints.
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
  const turned = (meta.orientation || 1) >= 5;
  const width = turned ? meta.height : meta.width;
  const height = turned ? meta.width : meta.height;
  const check = kind === "print" ? fourKCheck(width, height) : sizeCheck(width, height);
  if (!check.ok) fail(res, 400, check.why);
  const folder = `${kind === "print" ? "wall-print" : "wall"}/${req.user._id}`;
  const { url } = await uploadFile(req.file.buffer, req.file.mimetype, folder, req.file.originalname);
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

// the tee from My designs: its elements with the 4K print files in place, its pictures, the print list for the team
async function teeFromDesign(req, res) {
  const doc = await ownSavedDesign(req, res, req.body.design);
  if (await WallPost.exists({ user: req.user._id, source: doc._id, status: { $ne: "rejected" } })) fail(res, 409, "You already posted this design. Change it in the Design Room and save it as a new design to post it again.");
  const pictures = await picturesOf(doc);
  const sent = req.body.prints && typeof req.body.prints === "object" ? req.body.prints : {};
  const elements = (doc.elements || []).map((e) => ({ ...e }));
  const prints = [];
  for (const pic of pictures) {
    const el = elements[pic.index];
    const url = String(sent[pic.index] || "");
    if (url) {
      const size = await checkedPrint(res, url, req.user._id);
      if (!sameShape(size.width, size.height, pic.srcWidth, pic.srcHeight)) fail(res, 400, `The print file for the picture on the ${pic.side === "back" ? "back" : pic.side === "front" ? "front" : "sleeve"} is a different shape (${size.width} × ${size.height}) from the picture on the tee (${pic.srcWidth} × ${pic.srcHeight}). Send the same picture, only bigger.`);
      el.printSrc = url; // the print files use it in place of the picture
      delete el.printFile; // (a print-ready file made earlier from the small picture: made again from the 4K one)
      delete el.aiCopyOff;
      prints.push({ side: pic.side, position: pic.position, url, width: size.width, height: size.height, sent: true });
    } else if (pic.fourK) {
      prints.push({ side: pic.side, position: pic.position, url: el.printSrc && pic.width !== pic.srcWidth ? el.printSrc : el.src, width: pic.width, height: pic.height, sent: false });
    } else fail(res, 400, `The picture on the ${pic.side === "back" ? "back" : pic.side === "front" ? "front" : "sleeve"} is ${pic.width} × ${pic.height} px. Send its 4K print file (at least ${FOUR_K} px on the longer side).`);
  }
  for (const el of elements) delete el._id;
  const mockups = Object.fromEntries(["front", "back", "left", "right"].filter((s) => doc.mockups?.[s]).map((s) => [s, doc.mockups[s]]));
  return { from: "design", source: doc._id, garmentType: doc.garmentType, color: doc.color, size: doc.size || "M", elements, mockups, prints };
}

// the maker's own tee: pictures of each side, a 4K print file for each side and where it prints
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
  const seen = new Set();
  for (const s of sides) {
    const side = String(s?.side || "");
    if (!OWN_SIDES.includes(side) || seen.has(side)) continue;
    seen.add(side);
    const sleeve = SLEEVE_SIDES.includes(side);
    const word = sleeve ? `${side} sleeve` : side;
    if (!s.print) continue;
    // a sleeve's picture is optional; front and back always show theirs
    const withPicture = !sleeve || Boolean(s.mockup);
    if (withPicture && !ownWallFile(s.mockup, req.user._id, "wall")) fail(res, 400, `Add a picture of the tee's ${word}.`);
    const pos = positions.find((p) => p.key === String(s.position || "") && p.side === side);
    if (!pos) fail(res, 400, `Choose where the ${word} print goes.`);
    const size = await checkedPrint(res, s.print, req.user._id);
    if (withPicture) {
      const mock = await pictureSize(s.mockup);
      const fits = sizeCheck(mock?.width, mock?.height);
      if (!fits.ok) fail(res, 400, fits.why);
      mockups[side] = s.mockup;
    }
    const cm = pos.cmBySize?.M || pos.cmBySize?.L;
    elements.push({ type: "image", src: s.print, position: pos.key, side, ...fitPrint(cm, size.width / size.height), rotation: 0, zIndex: elements.length + 1 });
    prints.push({ side, position: pos.key, url: s.print, width: size.width, height: size.height, sent: true });
  }
  if (!elements.length) fail(res, 400, "Add at least one side: a picture of the tee and its 4K print file.");
  // (sleeves only, without their pictures: nothing would show the tee)
  if (!Object.keys(mockups).length) fail(res, 400, "Add a picture of the tee's front or back, so others can see it.");
  return { from: "own", garmentType: garment.key, color: colour.slug, size: "M", elements, mockups, prints };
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
