// IDENTEE Wall tees (4 Dec 2026): a maker posts a finished tee with 4K print files; everyone else sees only its
// pictures and orders it as it is; the maker is emailed (once per customer for a cart, on every order, never a name).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import Customization from "../models/customizationModel.js";
import GarmentType from "../models/garmentTypeModel.js";
import Notification from "../models/notificationModel.js";
import Setting from "../models/settingModel.js";
import WallPost from "../models/wallPostModel.js";
import WallBuyer from "../models/wallBuyerModel.js";
import { UPLOADS_DIR } from "../utils/imageStorage.js";
import { mailer } from "../utils/mailer.js";
import { FOUR_K, feedFilter, fitPrint, fourKCheck, lockedView, makerEmail, ownWallFile, sameShape, shownPost, teeSides } from "../services/wall.js";
import { checkDesign, copyTee, createTeePost } from "../controllers/wallTeeController.js";
import { tellCart, tellOrder } from "../services/wallSales.js";
import { customizationLine } from "../services/checkoutService.js";

const ME = { _id: "64a0000000000000000000aa", name: "Asha Rao", email: "asha@example.com" };
const BUYER = { _id: "64a0000000000000000000bb", name: "Ravi Kumar", email: "ravi@example.com" };
const ADMIN = { _id: "64a0000000000000000000cc", name: "Team", isAdmin: true };
const POST_ID = "64b0000000000000000000dd";
const DESIGN_ID = "64c0000000000000000000ee";

test("4K print files: at least 3,840 px on the longer side", () => {
  assert.equal(FOUR_K, 3840);
  assert.equal(fourKCheck(3840, 2000).ok, true);
  assert.equal(fourKCheck(2000, 4096).ok, true);
  const small = fourKCheck(2048, 2048);
  assert.equal(small.ok, false);
  assert.match(small.why, /2048 × 2048 px.*4K.*3840/);
  assert.equal(fourKCheck(0, 0).ok, false);
});

test("a 4K print file for a smaller picture must be the same shape (within 3 %)", () => {
  assert.equal(sameShape(4096, 4096, 1024, 1024), true);
  assert.equal(sameShape(3840, 2160, 1920, 1080), true);
  assert.equal(sameShape(4000, 4100, 1000, 1000), true, "2.5 % off: the same picture saved a little differently");
  assert.equal(sameShape(4096, 3000, 1024, 1024), false, "another shape would stretch the print");
  assert.equal(sameShape(0, 10, 10, 10), false);
});

test("a maker's own print file fills its print area, centred, from the top", () => {
  // a square picture in a 30 × 40 cm area: full width, 30 cm tall from the top
  assert.deepEqual(fitPrint([30, 40], 1), { x: 0, y: 0, width: 100, height: 75 });
  // a wide picture (2:1) in a 10 × 10 cm area: full width, half height
  assert.deepEqual(fitPrint([10, 10], 2), { x: 0, y: 0, width: 100, height: 50 });
  // a tall picture (1:2) in a 30 × 40 area: full height, 20 cm wide → 66.67 %, centred
  assert.deepEqual(fitPrint([30, 40], 0.5), { x: 16.67, y: 0, width: 66.67, height: 100 });
});

test("only a maker's own files can be posted (each customer has their own folder)", () => {
  assert.equal(ownWallFile(`/uploads/wall-print/${ME._id}/123-abc.png`, ME._id, "wall-print"), true);
  assert.equal(ownWallFile(`/uploads/wall-print/${BUYER._id}/123-abc.png`, ME._id, "wall-print"), false, "someone else's print file");
  assert.equal(ownWallFile(`/uploads/wall/${ME._id}/123-abc.png`, ME._id, "wall-print"), false, "a tee picture is not a print file");
  assert.equal(ownWallFile(`/uploads/wall-print/${ME._id}/../x.png`, ME._id, "wall-print"), false);
  assert.equal(ownWallFile("https://example.com/x.png", ME._id, "wall"), false);
  assert.equal(ownWallFile(`/uploads/wall/${ME._id}/a.png`, "not-an-id", "wall"), false);
});

test("the Wall shows only tees, and a tee shows its pictures — never its print files", () => {
  assert.equal(feedFilter().kind, "tee");
  const post = { _id: POST_ID, kind: "tee", user: ME, image: "/uploads/wall/f.png", title: "Tiger", tags: [], garmentType: "oversized-tee", color: "black", mockups: { front: "/f.png", back: "/b.png" }, prints: [{ url: "/uploads/wall-print/x.png" }], carts: 4, orders: 2, status: "approved" };
  const seen = shownPost(post);
  assert.deepEqual(seen.tee.sides.map((s) => s.side), ["front", "back"]);
  assert.equal(JSON.stringify(seen).includes("wall-print"), false, "no print file in what everyone sees");
  assert.equal(seen.carts, undefined, "the counts are for the maker");
  const mine = shownPost(post, { mine: true });
  assert.deepEqual({ carts: mine.carts, orders: mine.orders }, { carts: 4, orders: 2 });
  assert.deepEqual(teeSides({ front: "", left: "/l.png" }), [{ side: "left", label: "Left sleeve", url: "/l.png" }]);
});

test("a buyer's copy of a Wall tee is shown without its pictures or print files", () => {
  const view = lockedView({ _id: "d1", name: "Tiger", mockups: { front: "/f.png" }, fromWall: POST_ID, elements: [{ type: "image", src: "/uploads/wall-print/a.png", printSrc: "/uploads/wall-print/b.png", printFile: { key: "k" }, position: "centre-front", side: "front", x: 1 }] });
  assert.deepEqual(view.elements, [{ type: "image", position: "centre-front", side: "front" }]);
  assert.equal(view.locked, "wall");
  assert.equal(view.mockups.front, "/f.png");
});

test("the maker's email says what happened — never who did it", () => {
  const cart = makerEmail({ event: "cart", makerName: "Asha", title: "Neon <Tiger>", total: 3, link: "https://identee.co.in/wall/d/1", picture: "https://backend.identee.co.in/uploads/wall/f.png" });
  assert.match(cart.subject, /Someone added your design “Neon <Tiger>” to their cart/);
  assert.match(cart.text, /3 people have added it/);
  assert.match(cart.html, /Neon &lt;Tiger&gt;/, "the title is safe in the email");
  const order = makerEmail({ event: "order", title: "Tiger", pieces: 2, total: 5, link: "x" });
  assert.match(order.subject, /Someone ordered your design/);
  assert.match(order.text, /ordered 2 tees.*\n?.*5 tees of it ordered so far/s);
  for (const m of [cart, order]) assert.equal(/Ravi|ravi@/.test(m.text + m.html), false);
});

/* ---------- the requests ---------- */
const fakeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  return res;
};
const run = (handler, req) =>
  new Promise((resolve) => {
    const res = fakeRes();
    const json = res.json;
    res.json = (b) => (json(b), resolve({ status: res.statusCode, body: b, message: "" }), res);
    handler({ params: {}, query: {}, body: {}, ...req }, res, (err) => resolve({ status: res.statusCode === 200 && err ? 500 : res.statusCode, body: null, message: err?.message || "" }));
  });
function swap(t, model, methods) {
  const was = Object.fromEntries(Object.keys(methods).map((k) => [k, model[k]]));
  Object.assign(model, methods);
  t.after(() => Object.assign(model, was));
}
// a query that can be awaited, or .lean()ed / .select()ed / .sort()ed first
const q = (value) => {
  const p = Promise.resolve(value);
  for (const k of ["lean", "select", "sort", "populate", "limit"]) p[k] = () => q(value);
  return p;
};
const GARMENT = { key: "oversized-tee", label: "Oversized Tee", isActive: true, basePrice: 699, comparePrice: 899, sizes: ["S", "M", "L", "XL"], colors: [{ slug: "black", name: "Black", hex: "#111111" }, { slug: "quartz", name: "Quartz", hex: "#ccc", shopOnly: true }], printAreas: [], sizeChart: [] };

async function files(t) {
  const made = [];
  const put = async (folder, name, w, h) => {
    const dir = path.join(UPLOADS_DIR, folder, ME._id);
    fs.mkdirSync(dir, { recursive: true });
    await sharp({ create: { width: w, height: h, channels: 4, background: { r: 200, g: 30, b: 50, alpha: 1 } } }).png({ compressionLevel: 9 }).toFile(path.join(dir, name));
    made.push(path.join(dir, name));
    return `/uploads/${folder}/${ME._id}/${name}`;
  };
  t.after(() => made.forEach((f) => fs.rmSync(f, { force: true })));
  const tag = `wt-${process.pid}`;
  return {
    print4k: await put("wall-print", `${tag}-print.png`, 3840, 3840),
    printSmall: await put("wall-print", `${tag}-small.png`, 2000, 2000),
    printWide: await put("wall-print", `${tag}-wide.png`, 4096, 2048),
    mockFront: await put("wall", `${tag}-front.png`, 900, 1100),
    mockBack: await put("wall", `${tag}-back.png`, 900, 1100),
    design1k: await put("wall", `${tag}-art.png`, 1024, 1024),
  };
}

test("posting your own tee: the tee's pictures, a 4K print file per side and where it prints", async (t) => {
  const f = await files(t);
  const made = { posts: [], designs: [] };
  swap(t, GarmentType, { findOne: () => q(GARMENT) });
  swap(t, WallPost, { countDocuments: async () => 0, exists: async () => null, create: async (row) => (made.posts.push(row), { ...row, toObject: () => ({ ...row, createdAt: new Date() }) }) });
  swap(t, Customization, { create: async (row) => (made.designs.push(row), { ...row, _id: DESIGN_ID }) });
  swap(t, Notification, { create: async () => ({}) });
  const post = (body) => run(createTeePost, { user: ME, body: { title: "Red tiger", agree: true, from: "own", garmentType: "oversized-tee", color: "black", ...body } });

  assert.match((await post({ title: "ab" })).message, /title/);
  assert.match((await post({ agree: false })).message, /Tick the box/);
  assert.match((await post({ color: "quartz", sides: [] })).message, /colour/, "a shop-only colour is not offered");
  assert.match((await post({ sides: [] })).message, /at least one side/);
  assert.match((await post({ sides: [{ side: "front", print: f.print4k, position: "centre-front" }] })).message, /picture of the tee's front/);
  assert.match((await post({ sides: [{ side: "front", mockup: f.mockFront, print: f.printSmall, position: "centre-front" }] })).message, /must be 4K/);
  assert.match((await post({ sides: [{ side: "front", mockup: f.mockFront, print: f.print4k, position: "full-back" }] })).message, /where the front print goes/);
  const theirs = f.print4k.replace(ME._id, BUYER._id);
  assert.match((await post({ sides: [{ side: "front", mockup: f.mockFront, print: theirs, position: "centre-front" }] })).message, /print file is missing/, "only your own print files");
  assert.equal(made.posts.length, 0);

  const ok = await post({ about: "Hand drawn", tags: "tiger, red", sides: [{ side: "front", mockup: f.mockFront, print: f.print4k, position: "centre-front" }, { side: "back", mockup: f.mockBack, print: f.printWide, position: "full-back" }] });
  assert.equal(ok.status, 201, ok.message);
  const [p] = made.posts;
  assert.deepEqual({ kind: p.kind, from: p.from, status: p.status, garment: p.garmentType, color: p.color, image: p.image, width: p.width, height: p.height }, { kind: "tee", from: "own", status: "waiting", garment: "oversized-tee", color: "black", image: f.mockFront, width: 900, height: 1100 });
  assert.deepEqual(p.mockups, { front: f.mockFront, back: f.mockBack });
  assert.deepEqual(p.prints.map((x) => [x.side, x.position, x.width, x.height]), [["front", "centre-front", 3840, 3840], ["back", "full-back", 4096, 2048]]);
  // the locked copy: hidden from the maker's My designs, both print files placed in their areas
  const [d] = made.designs;
  assert.equal(d.wallSource, true);
  assert.ok(d.hiddenAt instanceof Date);
  assert.equal(String(d.fromWall), String(p._id));
  assert.equal(String(p.design), DESIGN_ID);
  assert.deepEqual(d.elements.map((e) => [e.position, e.side, e.src, e.y]), [["centre-front", "front", f.print4k, 0], ["full-back", "back", f.printWide, 0]]);
  assert.equal(JSON.stringify(ok.body).includes("wall-print"), false, "the answer has no print file");
});

// (5 Dec 2026) the owner: own tee pictures can have sleeve prints too; the sleeve's picture is optional
test("posting your own tee with sleeve prints: a 4K print file per sleeve, its picture optional", async (t) => {
  const f = await files(t);
  const made = { posts: [], designs: [] };
  swap(t, GarmentType, { findOne: () => q(GARMENT) });
  swap(t, WallPost, { countDocuments: async () => 0, exists: async () => null, create: async (row) => (made.posts.push(row), { ...row, toObject: () => ({ ...row, createdAt: new Date() }) }) });
  swap(t, Customization, { create: async (row) => (made.designs.push(row), { ...row, _id: DESIGN_ID }) });
  swap(t, Notification, { create: async () => ({}) });
  const post = (sides) => run(createTeePost, { user: ME, body: { title: "Sleeve tiger", agree: true, from: "own", garmentType: "oversized-tee", color: "black", sides } });
  const front = { side: "front", mockup: f.mockFront, print: f.print4k, position: "centre-front" };

  assert.match((await post([{ side: "left", print: f.print4k, position: "left-sleeve" }])).message, /front or back/, "a sleeve alone, with no picture of the tee");
  assert.match((await post([front, { side: "left", print: f.print4k, position: "right-sleeve" }])).message, /where the left sleeve print goes/);
  assert.match((await post([front, { side: "right", print: f.printSmall, position: "right-sleeve" }])).message, /must be 4K/);
  assert.match((await post([front, { side: "left", mockup: f.mockFront.replace(ME._id, BUYER._id), print: f.print4k, position: "left-sleeve" }])).message, /picture of the tee's left sleeve/, "a sleeve picture, when given, is the maker's own");
  assert.equal(made.posts.length, 0);

  const ok = await post([front, { side: "left", print: f.printWide, position: "left-sleeve" }, { side: "right", mockup: f.mockBack, print: f.print4k, position: "right-sleeve" }]);
  assert.equal(ok.status, 201, ok.message);
  const [p] = made.posts;
  assert.deepEqual(p.mockups, { front: f.mockFront, right: f.mockBack }, "only the pictures sent: no left sleeve picture");
  assert.deepEqual(p.prints.map((x) => [x.side, x.position, x.width]), [["front", "centre-front", 3840], ["left", "left-sleeve", 4096], ["right", "right-sleeve", 3840]]);
  assert.deepEqual(made.designs[0].elements.map((e) => [e.side, e.position, e.src]), [["front", "centre-front", f.print4k], ["left", "left-sleeve", f.printWide], ["right", "right-sleeve", f.print4k]]);
});

test("posting from My designs: every picture 4K, or a 4K print file of the same shape sent for it", async (t) => {
  const f = await files(t);
  const mine = { _id: DESIGN_ID, user: ME._id, garmentType: "oversized-tee", color: "black", size: "M", name: "Tiger", hiddenAt: null, players: [], mockups: { front: f.mockFront, back: f.mockBack, label: "/l.png" }, elements: [{ type: "image", src: f.design1k, position: "centre-front", side: "front", x: 10, y: 0, width: 80, height: 80, printFile: { key: "old" } }, { type: "text", text: "TIGER", position: "full-back", side: "back", x: 0, y: 0, width: 100, height: 20 }] };
  const made = { posts: [], designs: [] };
  let posted = null;
  swap(t, GarmentType, { findOne: () => q(GARMENT) });
  swap(t, Customization, { findOne: () => q(mine), create: async (row) => (made.designs.push(row), { ...row, _id: "64c0000000000000000000ff" }) });
  swap(t, WallPost, { countDocuments: async () => 0, exists: async () => null, findOne: () => q(posted), create: async (row) => (made.posts.push(row), { ...row, toObject: () => ({ ...row, createdAt: new Date() }) }) });
  swap(t, Notification, { create: async () => ({}) });

  const check = await run(checkDesign, { user: ME, params: { id: DESIGN_ID } });
  assert.equal(check.status, 200, check.message);
  assert.deepEqual(check.body.pictures.map((p) => [p.index, p.width, p.fourK]), [[0, 1024, false]]);
  assert.equal(check.body.words, 1);

  const post = (prints) => run(createTeePost, { user: ME, body: { title: "Tiger tee", agree: "true", from: "design", design: DESIGN_ID, prints } });
  assert.match((await post({})).message, /1024 × 1024 px.*4K print file/);
  assert.match((await post({ 0: f.printWide })).message, /different shape/);
  const ok = await post({ 0: f.print4k });
  assert.equal(ok.status, 201, ok.message);
  const [d] = made.designs;
  assert.equal(d.elements[0].src, f.design1k, "the picture stays (the tee looks the same)");
  assert.equal(d.elements[0].printSrc, f.print4k, "printed from the 4K file");
  assert.equal(d.elements[0].printFile, undefined, "an old print-ready file made from the small picture is not kept");
  assert.equal(d.elements[1].text, "TIGER");
  assert.deepEqual(made.posts[0].mockups, { front: f.mockFront, back: f.mockBack }, "the neck label close-up is not a tee picture");
  assert.equal(String(made.posts[0].source), DESIGN_ID);

  posted = { _id: "x", status: "waiting" };
  Object.assign(WallPost, { exists: async () => ({ _id: "x" }) });
  assert.equal((await post({ 0: f.print4k })).status, 409, "one post per design");
  Object.assign(Customization, { findOne: () => q({ ...mine, players: [{ name: "A", size: "M" }] }) });
  assert.match((await run(checkDesign, { user: ME, params: { id: DESIGN_ID } })).message, /Team designs/);
  Object.assign(Customization, { findOne: () => q({ ...mine, mockups: {} }) });
  assert.match((await run(checkDesign, { user: ME, params: { id: DESIGN_ID } })).message, /no tee pictures/);
});

test("Add to cart / Buy now: the buyer's own copy of the locked tee, made once", async (t) => {
  const post = { _id: POST_ID, kind: "tee", status: "approved", user: ME._id, title: "Tiger tee", design: DESIGN_ID };
  const source = { _id: DESIGN_ID, garmentType: "oversized-tee", color: "black", size: "M", mockups: { front: "/f.png" }, elements: [{ _id: "e1", type: "image", src: "/s.png", printSrc: "/p.png", position: "centre-front", side: "front" }] };
  let existing = null;
  const made = [];
  swap(t, WallPost, { findById: () => q(post) });
  swap(t, Customization, { findById: () => q(source), findOne: () => q(existing), create: async (row) => (made.push(row), { ...row, _id: "64d000000000000000000011" }) });
  const copy = await run(copyTee, { user: BUYER, params: { id: POST_ID } });
  assert.equal(copy.status, 201, copy.message);
  assert.equal(String(made[0].user), BUYER._id);
  assert.equal(String(made[0].fromWall), POST_ID);
  assert.equal(made[0].elements[0]._id, undefined);
  assert.equal(made[0].elements[0].printSrc, "/p.png", "the print files ride along for the team");
  existing = { _id: "64d000000000000000000022", garmentType: "oversized-tee" };
  assert.equal(String((await run(copyTee, { user: BUYER, params: { id: POST_ID } })).body.customizationId), existing._id, "the same copy until it is ordered");
  post.status = "waiting";
  assert.equal((await run(copyTee, { user: BUYER, params: { id: POST_ID } })).status, 404);
  post.status = "approved";
  post.kind = "picture";
  assert.equal((await run(copyTee, { user: BUYER, params: { id: POST_ID } })).status, 404);
});

test("a Wall tee is sold while the Wall is open and the tee is on it, at its name and the garment's price", async (t) => {
  const doc = { _id: DESIGN_ID, user: BUYER._id, fromWall: POST_ID, garmentType: "oversized-tee", name: "Tiger tee", size: "M", mockups: { front: "/f.png" }, elements: [{ type: "text", text: "HI" }] };
  let open = true;
  let onWall = true;
  swap(t, Customization, { findById: async () => doc });
  swap(t, GarmentType, { findOne: async () => GARMENT });
  swap(t, Setting, { findOne: ({ key }) => q(key === "general.wallOpen" ? { value: open } : null) });
  swap(t, WallPost, { exists: async () => (onWall ? { _id: POST_ID } : null) });
  const line = await customizationLine(DESIGN_ID, 2, "L", BUYER);
  assert.deepEqual({ name: line.name, unit: line.unitPrice, price: line.price, size: line.size }, { name: "Tiger tee — Oversized Tee", unit: 699, price: 1398, size: "L" });
  open = false;
  await assert.rejects(customizationLine(DESIGN_ID, 1, "L", BUYER), /not open yet/);
  await customizationLine(DESIGN_ID, 1, "L", { ...BUYER, _id: BUYER._id, isAdmin: true }).catch(() => assert.fail("the team can always try it"));
  open = true;
  onWall = false;
  await assert.rejects(customizationLine(DESIGN_ID, 1, "L", BUYER), /taken off the IDENTEE Wall/);
});

test("the maker is emailed once per customer for a cart, and on every real order — never for their own", async (t) => {
  const sent = [];
  const transport = mailer();
  swap(t, transport, { sendMail: async (m) => sent.push(m) });
  swap(t, Setting, { findOne: () => q(null) });
  const post = { _id: POST_ID, title: "Tiger tee", image: "/uploads/wall/f.png", user: { _id: ME._id, name: "Asha Rao", email: ME.email } };
  swap(t, WallPost, { findById: () => q(post), findOneAndUpdate: (_, change) => q({ carts: 1, orders: change.$inc.orders || 0 }) });
  const told = new Set();
  swap(t, WallBuyer, {
    updateOne: async (filter, change, opts) => {
      if ("cartMailAt" in filter) {
        if (told.has(String(filter.buyer))) throw Object.assign(new Error("dup"), { code: 11000 });
        told.add(String(filter.buyer));
      }
      return {};
    },
  });
  const copy = { _id: "d1", fromWall: POST_ID };
  await tellCart(copy, BUYER._id);
  await tellCart(copy, BUYER._id);
  assert.equal(sent.length, 1, "the second Add to cart by the same customer: no second email");
  assert.equal(sent[0].to, ME.email);
  assert.match(sent[0].subject, /added your design “Tiger tee” to their cart/);
  assert.match(sent[0].html, /https?:\/\/[^"]+\/uploads\/wall\/f\.png/, "the tee's picture by its full address");
  assert.equal(/Ravi|ravi@/.test(sent[0].text + sent[0].html), false);
  await tellCart(copy, ME._id);
  assert.equal(sent.length, 1, "the maker's own cart: nobody is told");
  await tellCart({ _id: "d2" }, BUYER._id);
  assert.equal(sent.length, 1, "not a Wall tee");

  swap(t, Customization, { find: () => q([{ _id: "d1", fromWall: POST_ID }]) });
  const lines = [{ customization: "d1", qty: 2 }, { customization: "d1", qty: 1 }, { product: "p1", qty: 5 }];
  await tellOrder({ _id: "o1", invoiceNumber: "VF-2026-0100", isTest: true }, lines, BUYER._id);
  assert.equal(sent.length, 1, "a test order tells nobody");
  await tellOrder({ _id: "o1", invoiceNumber: "VF-2026-0100" }, lines, ME._id);
  assert.equal(sent.length, 1, "the maker ordering their own tee");
  await tellOrder({ _id: "o1", invoiceNumber: "VF-2026-0100" }, lines, BUYER._id);
  assert.equal(sent.length, 2);
  assert.match(sent[1].subject, /Someone ordered your design/);
  assert.match(sent[1].text, /3 tees/);
});
