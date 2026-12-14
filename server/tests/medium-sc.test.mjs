// (14 Dec 2026) Group sc of the review's medium fixes:
// - shop search: values are plain text / numbers, the keyword and SKU are matched as words (no database patterns);
// - writing a review works when the order has a custom design first, and a refused review takes its photos away;
// - +/- on a ready-made cart line answers with the design lines' details too;
// - admin / seller: one or the other, and nobody locks the shop out of its admin pages;
// - customer list, review moderation and banners are admin-only; profile / review uploads are rate limited;
// - enquiry emails show visitor text as plain text, and the auto-reply carries none of it;
// - a Wall file must really be a PNG, JPG or WebP;
// - the Cloudinary-move undo file can really be undone.
// No server, no database: model calls are stubbed.
process.env.EMAIL_HOST = "127.0.0.1"; // the enquiry mailer checks its connection on import: let it fail at once
process.env.EMAIL_PORT = "9";
process.env.FILE_STORAGE = "local";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import sharp from "sharp";
import Product from "../models/productModel.js";
import Order from "../models/orderModel.js";
import User from "../models/userModel.js";
import Setting from "../models/settingModel.js";
import { UPLOADS_DIR } from "../utils/imageStorage.js";
import { getProducts, getProductBySku, createProductReview, addToCart, queryText, queryNumber, escapeRegex } from "../controllers/productControler.js";
import { updateUser, addTeamMember, tickValue, fullAdmin } from "../controllers/userControler.js";
import { uploadWallFile, WALL_FORMATS } from "../controllers/wallTeeController.js";
import { readUndoEntries, undoFilesNewestFirst, undoIds, undoLine } from "../utils/scMoveUndo.js";
import productRoutes from "../routes/productRoutes.js";
import userRoutes from "../routes/userRoutes.js";
import bannerRoutes from "../routes/bannerRoutes.js";

const saved = [];
const stub = (obj, name, fn) => {
  saved.push([obj, name, obj[name]]);
  obj[name] = fn;
};
afterEach(() => {
  while (saved.length) {
    const [obj, name, fn] = saved.pop();
    obj[name] = fn;
  }
});

// run an express handler (asyncHandler-wrapped) and collect what it answered or threw
const run = async (handler, req) => {
  const out = { status: 200, body: undefined, error: null };
  const res = {
    locals: {},
    status(c) {
      out.status = c;
      return this;
    },
    json(b) {
      out.body = b;
      return this;
    },
    set() {
      return this;
    },
  };
  await new Promise((resolve) => {
    const p = handler(req, res, (err) => {
      out.error = err || null;
      resolve();
    });
    Promise.resolve(p).then(() => setImmediate(resolve));
  });
  return out;
};

const ID = () => new mongoose.Types.ObjectId();

/* ---------- C3: shop search ---------- */
test("search values: only plain text / numbers get through, cut short; pattern characters are escaped", () => {
  assert.equal(queryText({ $ne: "x" }), "");
  assert.equal(queryText(["a", "b"]), "");
  assert.equal(queryText("  black  "), "black");
  assert.equal(queryText("x".repeat(200), 60).length, 60);
  assert.equal(queryNumber("499"), 499);
  assert.equal(queryNumber({ $gt: 0 }), null);
  assert.equal(queryNumber("abc"), null);
  assert.equal(queryNumber(""), null);
  assert.equal(escapeRegex("(a|aa)*$b"), "\\(a\\|aa\\)\\*\\$b");
});

test("getProducts: a pattern keyword is matched as words, operator objects and lists are dropped", async () => {
  let filter;
  stub(Product, "find", (f) => {
    filter = f;
    // (14 Dec 2026, group lo) getProducts now leaves the review voters out: .select(...) before .sort(...)
    const chain = { select: () => chain, sort: () => ({ lean: async () => [] }) };
    return chain;
  });
  const r = await run(getProducts, {
    query: { keyword: "(a|aa)*$b", color: { $ne: "x" }, brandname: ["a", "b"], from: "100", to: { $gt: 1 }, rating: "4" },
  });
  assert.equal(r.error, null);
  assert.deepEqual(r.body, []);
  assert.equal(filter.$or[0].brandname.$regex, "\\(a\\|aa\\)\\*\\$b");
  assert.equal(filter["productdetails.color"], undefined);
  assert.equal(filter.brandname, undefined);
  assert.deepEqual(filter.price, { $gte: 100 });
  assert.deepEqual(filter.rating, { $gte: 4 });
});

test("getProductBySku: the base SKU is matched as itself", async () => {
  let variantsFilter;
  stub(Product, "findOne", async () => ({ toObject: () => ({ price: 499 }) }));
  stub(Product, "find", (f) => {
    variantsFilter = f;
    return { select: async () => [] };
  });
  const r = await run(getProductBySku, { params: { sku: "(x+x+)+y-RED" } });
  assert.equal(r.error, null);
  assert.equal(variantsFilter.SKU.$regex, "^\\(x\\+x\\+\\)\\+y-");
});

/* ---------- C8 + A5: writing a review ---------- */
const reviewSetup = (orderItems) => {
  const productId = ID();
  const userId = ID();
  const orderId = String(ID());
  const product = { _id: productId, reviews: [], save: async () => {} };
  stub(Product, "findById", async () => product);
  stub(Order, "findById", async () => ({ _id: orderId, user: userId, orderStatus: "DELIVERED", orderItems: orderItems(productId) }));
  return { product, req: { params: { id: String(productId) }, body: { rating: "5", comment: "Lovely tee", orderId }, user: { _id: userId, name: "Asha" } } };
};

test("review: an order with a custom design line first no longer fails with a 500", async () => {
  const { product, req } = reviewSetup((pid) => [{ customization: ID(), name: "My design" }, { product: pid, name: "Ready tee" }]);
  const r = await run(createProductReview, req);
  assert.equal(r.error, null);
  assert.equal(r.status, 201);
  assert.equal(product.reviews.length, 1);
});

test("review: a refused review takes its stored photos away; a wrong order id is a 404", async () => {
  const dir = path.join(UPLOADS_DIR, "sc-test-reviews");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "photo.jpg");
  fs.writeFileSync(file, "x");
  try {
    const { req } = reviewSetup(() => [{ customization: ID() }]); // never bought this product
    req.files = [{ path: "/uploads/sc-test-reviews/photo.jpg" }];
    const r = await run(createProductReview, req);
    assert.match(String(r.error?.message), /purchased/);
    assert.equal(fs.existsSync(file), false);

    const bad = await run(createProductReview, { ...req, files: [], body: { ...req.body, orderId: "nope" } });
    assert.equal(bad.status, 404);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ---------- H2: +/- on a ready-made line keeps the design cards' details ---------- */
test("addToCart: the answer has the design lines filled in (customization populated)", async () => {
  const productId = ID();
  const lineId = ID();
  const populated = [];
  const cart = [{ _id: lineId, product: productId, size: "M", qty: 1, price: 499 }];
  cart.id = (id) => cart.find((c) => String(c._id) === String(id));
  const user = { _id: ID(), cartItems: cart, save: async () => {} };
  let calls = 0;
  stub(Product, "findById", async () => ({ _id: productId, productdetails: { stockBySize: [{ size: "M", stock: 9 }] }, toObject: () => ({ price: 499 }) }));
  stub(User, "findById", () => {
    calls += 1;
    if (calls === 1) return Promise.resolve(user);
    const q = {
      populate(arg) {
        populated.push(typeof arg === "string" ? arg : arg.path);
        return q;
      },
      then: (ok) => ok({ cartItems: ["filled"] }),
    };
    return q;
  });
  const r = await run(addToCart, { params: { id: String(productId) }, body: { cartItemId: String(lineId), size: "M", qty: 2, action: "set" }, user: { _id: user._id } });
  assert.equal(r.status, 200);
  assert.deepEqual(populated, ["cartItems.product", "cartItems.customization"]);
});

/* ---------- C5 / F2: admin or seller, never a locked-out shop ---------- */
const editSetup = ({ target, me, admins = 2 }) => {
  const doc = { ...target, save: async function () { return this; } };
  stub(User, "findById", async () => doc);
  stub(User, "countDocuments", async () => admins);
  return { doc, req: (body) => ({ params: { id: String(doc._id) }, body, user: me }) };
};

test("tick values and full admin access", () => {
  assert.equal(tickValue("false"), false);
  assert.equal(tickValue(true), true);
  assert.equal(tickValue(undefined), undefined);
  assert.equal(tickValue("yes"), undefined);
  assert.equal(fullAdmin({ isAdmin: true, isSeller: true }), false);
  assert.equal(fullAdmin({ isAdmin: true }), true);
});

test("updateUser: ticking Seller on your own admin account is refused", async () => {
  const me = { _id: ID() };
  const { req } = editSetup({ target: { _id: me._id, isAdmin: true, isSeller: false }, me });
  const r = await run(updateUser, req({ isAdmin: false, isSeller: true }));
  assert.match(String(r.error?.message), /your own admin access/);
});

test("updateUser: admin + seller together is refused; the only admin can't be made a seller", async () => {
  const me = { _id: ID() };
  let s = editSetup({ target: { _id: ID(), isAdmin: true, isSeller: false }, me });
  let r = await run(updateUser, s.req({ isAdmin: true, isSeller: true }));
  assert.match(String(r.error?.message), /admin or a seller, not both/);

  s = editSetup({ target: { _id: ID(), isAdmin: true, isSeller: false }, me, admins: 1 });
  r = await run(updateUser, s.req({ isAdmin: "false", isSeller: false })); // text "false" counts too
  assert.match(String(r.error?.message), /only admin/);
});

test("updateUser: a co-admin can be made a seller when another admin remains; a customer can be made an admin", async () => {
  const me = { _id: ID() };
  let s = editSetup({ target: { _id: ID(), isAdmin: true, isSeller: false }, me, admins: 2 });
  let r = await run(updateUser, s.req({ isAdmin: false, isSeller: true }));
  assert.equal(r.error, null);
  assert.equal(s.doc.isAdmin, false);
  assert.equal(s.doc.isSeller, true);

  s = editSetup({ target: { _id: ID(), isAdmin: false, isSeller: false }, me });
  r = await run(updateUser, s.req({ isAdmin: true, isSeller: false }));
  assert.equal(r.error, null);
  assert.equal(s.doc.isAdmin, true);
});

test("addTeamMember: an admin is not also made a seller", async () => {
  stub(User, "findOne", async () => ({ _id: ID(), name: "Ravi", isAdmin: true, isSeller: false, save: async () => {} }));
  const r = await run(addTeamMember, { body: { email: "ravi@example.com", role: "seller" }, user: { name: "Owner" } });
  assert.match(String(r.error?.message), /admin or a seller, not both/);
});

/* ---------- C9 + A5: who may use which route ---------- */
const guards = (router, method, routePath) => {
  const layer = router.stack.find((l) => l.route?.path === routePath && l.route.methods[method]);
  return layer.route.stack.filter((s) => !s.method || s.method === method).map((s) => s.name);
};

test("routes: customer list, review moderation and banners are admin-only; uploads are counted first", () => {
  assert.ok(guards(userRoutes, "get", "/").includes("adminOnly"));
  for (const [m, p] of [["get", "/reviews/pending"], ["get", "/reviews/all"], ["delete", "/reviews/:reviewId"], ["put", "/:id/reviews/:reviewId/approve"], ["put", "/:id/reviews/:reviewId/response"]]) {
    assert.ok(guards(productRoutes, m, p).includes("adminOnly"), `${m} ${p}`);
  }
  for (const layer of bannerRoutes.stack) {
    const names = layer.route.stack.map((s) => s.name);
    if (!layer.route.methods.get) assert.ok(names.includes("adminOnly"), layer.route.path);
    assert.ok(!names.includes("adminOrSeller"), layer.route.path);
  }
  // the per-customer limit runs before the photos are read and stored
  // (protect, the limit, then multer / realPictures / store, then the controller: the limit is second — the next test
  // proves stack[1] is the limiter)
  const review = guards(productRoutes, "post", "/:id/reviews");
  assert.equal(review.length, 6);
  const profile = guards(userRoutes, "put", "/profile");
  assert.equal(profile.length, 6);
});

test("rate limit: the review route answers 429 after 10 tries by one customer", async () => {
  const layer = productRoutes.stack.find((l) => l.route?.path === "/:id/reviews" && l.route.methods.post);
  const limit = layer.route.stack.filter((s) => s.method === "post")[1].handle;
  const req = { user: { _id: ID() }, ip: "1.2.3.4" };
  let passed = 0;
  let refused = 0;
  for (let i = 0; i < 12; i += 1) {
    const res = { set() {}, status() { refused += 1; return { json() {} }; } };
    limit(req, res, () => (passed += 1));
  }
  assert.equal(passed, 10);
  assert.equal(refused, 2);
});

/* ---------- B5 / C2: enquiry emails ---------- */
test("enquiry: visitor text is plain text in the shop's copy; the auto-reply has none of it", async () => {
  const { transporter, fieldRow, autoReplyBody, greetingName } = await import("../utils/enquiryMailSender.js");
  const { bulkEnquiry } = await import("../controllers/Enquirycontroller.js");
  assert.equal(greetingName("Asha"), "Asha");
  assert.equal(greetingName("Mary-Jane O'Neil"), "Mary-Jane");
  assert.equal(greetingName('<a href="https://evil.example">refund</a>'), "");
  assert.equal(greetingName("evil.example/refund is waiting"), "");
  assert.equal(greetingName("Claim your refund at evil.example"), "Claim"); // one plain word, nothing more
  assert.match(fieldRow("Message", "<b>hi</b>\nthere"), /&lt;b&gt;hi&lt;\/b&gt;<br\/>there/);
  assert.match(autoReplyBody("<i>x</i>", "Bulk Purchase"), /Hi there,/);

  const sent = [];
  stub(transporter, "sendMail", async (m) => sent.push(m));
  stub(Setting, "find", () => ({ lean: async () => [] }));
  const evil = '<a href="https://evil.example/refund">Your refund is waiting</a>';
  const r = await run(bulkEnquiry, {
    body: { firstName: evil, email: "victim@example.com", phone: "99999", preferredTime: `<b>${evil}</b>`, message: evil },
  });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 2);
  for (const m of sent) {
    assert.ok(!m.html.includes("<a href"), "no visitor link in any email");
    assert.ok(!m.subject.includes("evil"), "no visitor text in the subject");
  }
  const reply = sent.find((m) => m.to === "victim@example.com");
  assert.ok(!reply.html.includes("evil.example"), "the auto-reply carries none of the visitor's words");
  const shop = sent.find((m) => m.to !== "victim@example.com");
  assert.ok(shop.html.includes("&lt;a href="), "the shop still sees what was typed, as text");
});

/* ---------- C1: Wall files ---------- */
test("Wall file: an SVG drawing is refused; PNG / JPG / WebP are the kinds kept", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="3000"><script>alert(1)</script><rect width="10" height="10"/></svg>');
  const r = await run(uploadWallFile, { query: { kind: "mockup" }, file: { buffer: svg, mimetype: "image/png", originalname: "x.svg" }, user: { _id: ID() } });
  assert.equal(r.status, 400);
  assert.match(String(r.error?.message), /PNG, JPG or WebP/);
  assert.deepEqual(Object.keys(WALL_FORMATS).sort(), ["jpeg", "png", "webp"]);
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer();
  assert.equal((await sharp(png).metadata()).format in WALL_FORMATS, true);
});

/* ---------- C6: the Cloudinary-move undo ---------- */
test("undo file: ids come back as database ids (also the old undo.json's text ids); newest run first", () => {
  const id = new mongoose.Types.ObjectId();
  const line = undoLine("products", id, { "images.0": "https://res.cloudinary.com/x/image/upload/v1/a.png" });
  const [entry] = readUndoEntries(`${line}\n`, "undo-2026-12-14T10-00-00-000Z.jsonl");
  assert.deepEqual(entry._id, { $oid: String(id) });
  const [back] = undoIds(entry._id);
  assert.ok(back instanceof mongoose.Types.ObjectId);
  assert.equal(String(back), String(id));

  // the old undo.json: ids saved as plain text (JSON.stringify ran ObjectId.toJSON first)
  const old = readUndoEntries(JSON.stringify([{ collection: "products", _id: id, fields: {} }]), "undo.json");
  assert.equal(typeof old[0]._id, "string");
  const tries = undoIds(old[0]._id);
  assert.ok(tries[0] instanceof mongoose.Types.ObjectId);
  assert.equal(tries[1], String(id));

  assert.deepEqual(undoFilesNewestFirst(["map.json", "undo.json", "undo-2026-12-01T00-00-00-000Z.jsonl", "undo-2026-12-14T00-00-00-000Z.jsonl"]), [
    "undo-2026-12-14T00-00-00-000Z.jsonl",
    "undo-2026-12-01T00-00-00-000Z.jsonl",
    "undo.json",
  ]);
});
