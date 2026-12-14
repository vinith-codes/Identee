// (14 Dec 2026) Group sc of the review's LOW fixes:
// - login codes: many requests at the same moment send ONE code (the gap and the cap are claimed in one step);
// - "Helpful" votes: one per customer per review;
// - add to cart: the quantity must be a whole number (0 only takes a line away);
// - Home showcase + product banners: hidden tees are left out;
// - the old DELETE /api/products/:id follows the delete rules (not live, not ordered, not a Studio tee);
// - the old GET /api/products/getcart no longer fails on a Design Room line;
// - "Add a team member": an unknown role is refused (it used to give admin);
// - admin "edit user": a bad email is refused, an email on another account is a clear 409;
// - "Share my tee": a daily cap per visitor and for the whole site;
// - updateChatExpiry: an index without an expiry is made again with one.
// No server, no database: model calls are stubbed.
process.env.EMAIL_HOST = "127.0.0.1"; // a mailer that checks its connection on import: let it fail at once
process.env.EMAIL_PORT = "9";
process.env.FILE_STORAGE = "local";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Product from "../models/productModel.js";
import Order from "../models/orderModel.js";
import User from "../models/userModel.js";
import CategoryBanner from "../models/categoryBannerModel.js";
import { addToCart, getCart, deleteProduct, markReviewHelpful } from "../controllers/productControler.js";
import { updateUser, addTeamMember } from "../controllers/userControler.js";
import { getCategoryShowcase } from "../controllers/categoryBannerController.js";
import { getBanners } from "../controllers/bannerController.js";
import { claimOtpSend, releaseOtpSend, storeOtpCode } from "../utils/scOtpClaim.js";
import { RESEND_COOLDOWN_MS, SEND_WINDOW_MS, MAX_SENDS_PER_WINDOW } from "../utils/otp.js";
import { chatExpiryAction } from "../utils/scChatExpiryPlan.js";
import { shareDailyCap } from "../utils/scShareCap.js";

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

/* ---------- C1: login codes ---------- */
// A tiny stand-in for the OtpChallenge collection: each call reads and writes in one go, as MongoDB does for one
// document — so requests sent "at the same moment" behave as they would on the real database.
const fakeOtpStore = () => {
  const docs = new Map();
  const t = (d) => (d == null ? null : new Date(d).getTime());
  const matches = (doc, f) => {
    if (!doc) return false;
    if (f.windowStart?.$lt && !(t(doc.windowStart) < t(f.windowStart.$lt))) return false;
    if (f.sendCount?.$lt != null && !(doc.sendCount < f.sendCount.$lt)) return false;
    if ("lastSentAt" in f && t(doc.lastSentAt) !== t(f.lastSentAt)) return false;
    if (f.$or && !f.$or.some((o) => (o.lastSentAt === null ? doc.lastSentAt == null : doc.lastSentAt != null && t(doc.lastSentAt) <= t(o.lastSentAt.$lte)))) return false;
    return true;
  };
  const apply = (doc, u) => {
    Object.assign(doc, u.$set || {});
    for (const [k, v] of Object.entries(u.$inc || {})) doc[k] = (doc[k] || 0) + v;
  };
  const tick = () => new Promise((r) => setImmediate(r));
  return {
    docs,
    async updateOne(f, u, o = {}) {
      await tick();
      let doc = docs.get(f.identifier);
      if (!doc && o.upsert) {
        docs.set(f.identifier, { ...u.$setOnInsert });
        return { matchedCount: 0, upsertedCount: 1 };
      }
      if (!matches(doc, f)) return { matchedCount: 0 };
      if (!u.$setOnInsert) apply(doc, u);
      return { matchedCount: 1 };
    },
    async findOneAndUpdate(f, u) {
      await tick();
      const doc = docs.get(f.identifier);
      if (!matches(doc, f)) return null;
      const before = { ...doc };
      apply(doc, u);
      return before;
    },
    async findOne(f) {
      await tick();
      return docs.get(f.identifier) || null;
    },
  };
};

test("login codes: 30 requests at the same moment claim ONE send; the rest are told to wait", async () => {
  const store = fakeOtpStore();
  const now = Date.now();
  const results = await Promise.all(Array.from({ length: 30 }, () => claimOtpSend(store, { identifier: "a@b.co", channel: "email", now })));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.ok(results.filter((r) => !r.ok).every((r) => /Please wait \d+s/.test(r.message)));
  assert.equal(store.docs.get("a@b.co").sendCount, 1);
});

test("login codes: after the gap a new code may go; the 15-minute cap still holds; a new window starts again", async () => {
  const store = fakeOtpStore();
  let now = Date.now();
  for (let i = 0; i < MAX_SENDS_PER_WINDOW; i++) {
    assert.equal((await claimOtpSend(store, { identifier: "x@y.in", channel: "email", now })).ok, true, `send ${i + 1}`);
    now += RESEND_COOLDOWN_MS;
  }
  const refused = await claimOtpSend(store, { identifier: "x@y.in", channel: "email", now });
  assert.equal(refused.ok, false);
  assert.match(refused.message, /Too many codes/);
  now += SEND_WINDOW_MS + 1;
  assert.equal((await claimOtpSend(store, { identifier: "x@y.in", channel: "email", now })).ok, true);
});

test("login codes: a code that couldn't be sent gives the claim back; a sent one stores its code", async () => {
  const store = fakeOtpStore();
  const now = Date.now();
  const claim = await claimOtpSend(store, { identifier: "c@d.in", channel: "email", now });
  await releaseOtpSend(store, { identifier: "c@d.in", now, previousSentAt: claim.previousSentAt });
  assert.equal(store.docs.get("c@d.in").sendCount, 0);
  assert.equal((await claimOtpSend(store, { identifier: "c@d.in", channel: "email", now })).ok, true); // retry at once
  await storeOtpCode(store, { identifier: "c@d.in", channel: "email", codeHash: "h", expiresAt: new Date(now + 1) });
  assert.equal(store.docs.get("c@d.in").codeHash, "h");
  assert.equal(store.docs.get("c@d.in").attempts, 0);
});

/* ---------- C4: Helpful votes ---------- */
test("Helpful: the vote counts only when this customer hasn't voted; a repeat changes nothing", async () => {
  const me = ID();
  const [productId, reviewId] = [String(ID()), String(ID())];
  let call;
  stub(Product, "updateOne", async (f, u, o) => {
    call = { f, u, o };
    return { matchedCount: 1 };
  });
  let r = await run(markReviewHelpful, { params: { productId, reviewId }, user: { _id: me } });
  assert.equal(r.error, null);
  assert.deepEqual(call.f.reviews.$elemMatch.helpfulBy, { $ne: me });
  assert.deepEqual(call.u.$addToSet, { "reviews.$.helpfulBy": me });
  assert.deepEqual(call.u.$inc, { "reviews.$.helpful": 1 });
  // (14 Dec 2026, group lo) the two voter fields are in the review model now, so strict: false is no longer needed
  assert.equal(call.o?.strict, undefined);

  stub(Product, "updateOne", async () => ({ matchedCount: 0 }));
  stub(Product, "exists", async () => ({ _id: productId }));
  r = await run(markReviewHelpful, { params: { productId, reviewId }, user: { _id: me } });
  assert.equal(r.status, 200);
  assert.equal(r.body.already, true);

  stub(Product, "exists", async () => null);
  r = await run(markReviewHelpful, { params: { productId, reviewId }, user: { _id: me } });
  assert.equal(r.status, 404);
});

/* ---------- C5: add to cart quantity ---------- */
const cartSetup = () => {
  // addToCart logs every step; quiet here (that much output confuses the `node --test` runner on Windows)
  stub(console, "log", () => {});
  const product = { _id: ID(), isHidden: false, productdetails: { stockBySize: [{ size: "M", stock: 5 }] }, toObject: () => ({ price: 499 }) };
  const user = { _id: ID(), cartItems: [], save: async () => {} };
  stub(Product, "findById", async () => product);
  let calls = 0;
  stub(User, "findById", (...a) => {
    calls += 1;
    if (calls === 1) return Promise.resolve(user);
    const done = { cartItems: user.cartItems };
    return { populate: () => ({ populate: async () => done }) };
  });
  return { user, req: (body) => ({ params: { id: String(product._id) }, body: { size: "M", ...body }, user: { _id: user._id } }) };
};

test("addToCart: half a tee, text or 0 for a new line is refused; '2' as text is 2", async () => {
  for (const qty of [0.5, "abc", -1, 0]) {
    const { user, req } = cartSetup();
    const r = await run(addToCart, req({ qty }));
    assert.equal(r.status, 400, `qty ${qty}`);
    assert.equal(user.cartItems.length, 0);
  }
  const { user, req } = cartSetup();
  const r = await run(addToCart, req({ qty: "2" }));
  assert.equal(r.status, 200);
  assert.equal(user.cartItems[0].qty, 2);
  assert.equal(user.cartItems[0].price, 998);
});

/* ---------- C10: the old getcart ---------- */
test("getcart: a Design Room line (no product) no longer fails the whole cart", async () => {
  const user = {
    cartItems: [
      { product: null, toObject: () => ({ customization: "c1", qty: 1 }) },
      { product: { toObject: () => ({ price: 499 }) }, toObject: () => ({ qty: 2 }) },
    ],
  };
  stub(User, "findById", () => ({ populate: async () => user }));
  const r = await run(getCart, { user: { _id: ID() } });
  assert.equal(r.error, null);
  assert.equal(r.body.cartItems.length, 2);
  assert.equal(r.body.cartItems[0].customization, "c1");
  assert.equal(r.body.cartItems[1].product.price, 499);
});

/* ---------- C9: the old DELETE /api/products/:id ---------- */
test("delete product (old route): a live, an ordered or a Studio tee is refused; a hidden unordered one is deleted", async () => {
  const admin = { _id: ID(), isAdmin: true };
  let deleted = 0;
  stub(Product, "findByIdAndDelete", async () => {
    deleted += 1;
  });
  const tryDelete = async (product, ordered) => {
    stub(Product, "findById", async () => product);
    stub(Order, "exists", async () => (ordered ? { _id: ID() } : null));
    return run(deleteProduct, { params: { id: String(product._id) }, user: admin });
  };
  let r = await tryDelete({ _id: ID(), isHidden: false }, false);
  assert.equal(r.status, 409);
  assert.match(r.error.message, /live in the shop/);
  r = await tryDelete({ _id: ID(), isHidden: true, readyDesign: ID() }, false);
  assert.match(r.error.message, /Studio/);
  r = await tryDelete({ _id: ID(), isHidden: true }, true);
  assert.equal(r.status, 409);
  assert.match(r.error.message, /has been ordered/);
  assert.equal(deleted, 0);
  r = await tryDelete({ _id: ID(), isHidden: true }, false);
  assert.equal(r.error, null);
  assert.equal(deleted, 1);
});

/* ---------- C6: Home showcase + banners ---------- */
test("Home showcase and product banners leave hidden tees out", async () => {
  stub(CategoryBanner, "find", () => ({ sort: async () => [{ category: "Oversized", image: "/x.jpg" }] }));
  let filter;
  stub(Product, "find", (f) => {
    filter = f;
    return { sort: () => ({ limit: () => ({ select: async () => [] }) }) };
  });
  let r = await run(getCategoryShowcase, {});
  assert.equal(r.error, null);
  assert.deepEqual(filter.isHidden, { $ne: true });

  stub(Product, "find", (f) => {
    filter = f;
    return { select: async () => [] };
  });
  r = await run(getBanners, { query: {} });
  assert.deepEqual(filter.isHidden, { $ne: true });
});

/* ---------- C11: Add a team member ---------- */
test("addTeamMember: a missing, misspelt or built-in role is refused (it used to give admin)", async () => {
  let looked = false;
  stub(User, "findOne", async () => {
    looked = true;
    return null;
  });
  stub(User, "create", async () => assert.fail("no account may be made"));
  for (const role of [undefined, "sellers", "constructor", "toString", "__proto__"]) {
    const r = await run(addTeamMember, { body: { email: "new@example.com", role }, user: { name: "Owner" } });
    assert.equal(r.status, 400, String(role));
    assert.match(String(r.error?.message), /admin, seller or delivery/);
  }
  assert.equal(looked, false);
});

/* ---------- C12: admin edit user email ---------- */
test("updateUser: a bad email is refused, one on another account is a 409, a good one is saved", async () => {
  const doc = { _id: ID(), name: "Ravi", email: "ravi@gmail.com", isAdmin: false, isSeller: false, save: async function () {
    return this;
  } };
  stub(User, "findById", async () => doc);
  const req = (email) => ({ params: { id: String(doc._id) }, body: { email }, user: { _id: ID() } });

  let r = await run(updateUser, req("not an email"));
  assert.equal(r.status, 400);
  assert.equal(doc.email, "ravi@gmail.com");

  stub(User, "exists", async () => ({ _id: ID() }));
  r = await run(updateUser, req("Asha@Gmail.com"));
  assert.equal(r.status, 409);
  assert.equal(doc.email, "ravi@gmail.com");

  stub(User, "exists", async () => null);
  r = await run(updateUser, req("  Ravi.K@Gmail.com "));
  assert.equal(r.error, null);
  assert.equal(doc.email, "ravi.k@gmail.com");

  r = await run(updateUser, req("")); // nothing sent: the email stays
  assert.equal(doc.email, "ravi.k@gmail.com");
});

/* ---------- A8 / C13: Share my tee daily cap ---------- */
const shareCall = (cap, ip, method = "POST", p = "/") =>
  new Promise((resolve) => {
    const res = {
      code: 200,
      status(c) {
        this.code = c;
        return this;
      },
      json() {
        resolve(this.code);
        return this;
      },
      set() {
        return this;
      },
    };
    cap({ method, path: p, ip }, res, () => resolve("next"));
  });

test("Share my tee: a visitor's daily cap and the site's daily cap; opening a share link is never counted", async () => {
  let clock = 1_000_000;
  const cap = shareDailyCap({ perVisitor: 2, perDay: 3, now: () => clock });
  assert.equal(await shareCall(cap, "1.1.1.1"), "next");
  assert.equal(await shareCall(cap, "1.1.1.1"), "next");
  assert.equal(await shareCall(cap, "1.1.1.1"), 429); // this visitor: 2 a day
  assert.equal(await shareCall(cap, "2.2.2.2"), "next");
  assert.equal(await shareCall(cap, "3.3.3.3"), 429); // the whole site: 3 a day
  for (let i = 0; i < 5; i++) assert.equal(await shareCall(cap, "1.1.1.1", "GET", "/1734000000000-abcdef0123"), "next");
  clock += 24 * 60 * 60 * 1000;
  assert.equal(await shareCall(cap, "3.3.3.3"), "next"); // a new day
});

/* ---------- C15: updateChatExpiry ---------- */
test("chat expiry: an index without an expiry is made again (it said 'already right')", () => {
  const days = 30 * 86400;
  assert.equal(chatExpiryAction(days, { name: "updatedAt_1" }), "remake");
  assert.equal(chatExpiryAction(days, { expireAfterSeconds: days }), "right");
  assert.equal(chatExpiryAction(days, { expireAfterSeconds: 7 * 86400 }), "change");
  assert.equal(chatExpiryAction(days, null), "add");
  assert.equal(chatExpiryAction(0, { expireAfterSeconds: days }), "remove");
  assert.equal(chatExpiryAction(0, { name: "updatedAt_1" }), "right");
  assert.equal(chatExpiryAction(0, null), "right");
});
