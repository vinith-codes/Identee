// (14 Dec 2026) Two fixes from the line-by-line review:
// 1. a review vote with a wrong id used to stop the whole server (no error guard) — now a 404 / ordinary error;
// 2. a customer's copy of a shop tee shares the shop tee's mockup pictures — they are kept while anything uses them.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import Product from "../models/productModel.js";
import Customization from "../models/customizationModel.js";
import ReadyDesign from "../models/readyDesignModel.js";
import WallPost from "../models/wallPostModel.js";
import Order from "../models/orderModel.js";
import { markReviewHelpful, markReviewNotHelpful } from "../controllers/productControler.js";
import { mockupInUse } from "../controllers/customizationController.js";

// stand-in database answers: each model's own method is put back after every test
const saved = [];
const stub = (model, name, fn) => {
  saved.push([model, name, model[name]]);
  model[name] = fn;
};
afterEach(() => {
  while (saved.length) {
    const [model, name, fn] = saved.pop();
    model[name] = fn;
  }
});

const fakeRes = () => {
  const res = { code: 200, body: null };
  res.status = (c) => ((res.code = c), res);
  res.json = (b) => ((res.body = b), res);
  return res;
};
// runs the route like Express does and reports what came back (or what went to the error handler)
const run = async (handler, params) => {
  const res = fakeRes();
  let passed = null;
  await handler({ params, user: { _id: "u1" } }, res, (err) => (passed = err));
  return { res, passed };
};
const ID = "64b7f0c2a1b2c3d4e5f60718";
const ID2 = "64b7f0c2a1b2c3d4e5f60719";

test("review vote: a wrong id answers 404 and never touches the database", async () => {
  let called = false;
  stub(Product, "updateOne", async () => ((called = true), { matchedCount: 1 }));
  for (const params of [{ productId: "not-an-id", reviewId: ID }, { productId: ID, reviewId: "x" }, { productId: "", reviewId: "" }]) {
    const { res, passed } = await run(markReviewHelpful, params);
    assert.equal(res.code, 404);
    assert.equal(passed, null);
  }
  assert.equal(called, false);
});

test("review vote: a database failure goes to the error handler instead of stopping the server", async () => {
  stub(Product, "updateOne", async () => {
    throw new Error("database down");
  });
  const { passed } = await run(markReviewNotHelpful, { productId: ID, reviewId: ID2 });
  assert.equal(passed?.message, "database down");
});

test("review vote: counts up in one step, 404 when the review isn't there", async () => {
  const calls = [];
  stub(Product, "updateOne", async (filter, update) => (calls.push({ filter, update }), { matchedCount: calls.length === 1 ? 1 : 0 }));
  stub(Product, "exists", async () => null); // (the review isn't there at all)
  const ok = await run(markReviewHelpful, { productId: ID, reviewId: ID2 });
  assert.equal(ok.res.code, 200);
  assert.equal(ok.res.body.message, "Marked as helpful");
  // (14 Dec 2026, low C4) one vote per customer: the voter's id is kept with the count (tests/low-sc.test.mjs)
  assert.deepEqual(calls[0].update, { $inc: { "reviews.$.helpful": 1 }, $addToSet: { "reviews.$.helpfulBy": "u1" } });
  assert.deepEqual(calls[0].filter, { _id: ID, reviews: { $elemMatch: { _id: ID2, helpfulBy: { $ne: "u1" } } } });
  const missing = await run(markReviewNotHelpful, { productId: ID, reviewId: ID2 });
  assert.equal(missing.res.code, 404);
  assert.deepEqual(calls[1].update, { $inc: { "reviews.$.notHelpful": 1 }, $addToSet: { "reviews.$.notHelpfulBy": "u1" } });
});

// each model answers "used" only when asked about `usedBy`; the query is kept so its shape can be checked
const answer = (usedBy) => {
  const asked = {};
  for (const [name, model] of Object.entries({ Customization, ReadyDesign, Product, WallPost, Order })) {
    stub(model, "exists", async (q) => ((asked[name] = q), name === usedBy ? { _id: "x" } : null));
  }
  return asked;
};
const URL = "https://backend.identee.co.in/uploads/mockups/front-123.jpg";

test("mockupInUse: a picture used by nothing else may go", async () => {
  answer(null);
  assert.equal(await mockupInUse(URL, ID), false);
});

test("mockupInUse: kept while a shop tee, its product card, a Wall post, an order or another design uses it", async () => {
  for (const user of ["ReadyDesign", "Product", "WallPost", "Order", "Customization"]) {
    answer(user);
    assert.equal(await mockupInUse(URL, ID), true, `kept for ${user}`);
  }
});

test("mockupInUse: looks at the shop tee's own pictures AND every colour's pictures, and skips the design itself", async () => {
  const asked = answer(null);
  await mockupInUse(URL, ID);
  const ready = JSON.stringify(asked.ReadyDesign);
  assert.ok(ready.includes('"mockups.front"') && ready.includes('"colours.mockups.front"') && ready.includes('"colours.mockups.back"'));
  assert.deepEqual(asked.Product, { images: URL });
  assert.deepEqual(asked.Order, { "orderItems.image": URL });
  assert.ok(JSON.stringify(asked.WallPost).includes('"image"'));
  assert.deepEqual(asked.Customization._id, { $ne: ID });
});

test("mockupInUse: if a check fails, the answer is an error (so nothing gets deleted)", async () => {
  answer(null);
  stub(Order, "exists", async () => {
    throw new Error("database down");
  });
  await assert.rejects(mockupInUse(URL, ID), /database down/);
});
