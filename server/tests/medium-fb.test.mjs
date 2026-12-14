// (14 Dec 2026) Group fb of the review's medium fixes, server side:
// - Restock and the product wizard apply only the admin's change on top of today's stock (sales made meanwhile stay);
// - a live product, or a Studio tee's product, is never deleted from Ready-made (and a Studio tee isn't rewritten there).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import Product from "../models/productModel.js";
import Order from "../models/orderModel.js";
import { mergeStockEdit, mergedStock, readStockEntry, restockUpdate } from "../utils/fbStockEdit.js";
import { deleteGroup, deleteRefusal, saveGroup, setColourStock } from "../controllers/productAdminController.js";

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
const admin = { _id: "64b7f0c2a1b2c3d4e5f60718", isAdmin: true };
// runs an express-async-handler controller; resolves with { status, body } or the error passed on
const call = (handler, req) =>
  new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(n) {
        this.statusCode = n;
        return this;
      },
      json(body) {
        resolve({ status: this.statusCode, body });
      },
    };
    handler(req, res, (err) => resolve({ error: err }));
  });
// Product.find(..).select(..) → docs (awaitable either way)
const found = (docs) => () => {
  const p = Promise.resolve(docs);
  p.select = () => Promise.resolve(docs);
  return p;
};

test("stock: only the admin's change is added to today's stock", () => {
  assert.equal(mergedStock(3, 15, 5), 13); // saw 5, typed 15 (+10), 2 sold meanwhile → 13, not 15
  assert.equal(mergedStock(3, 0, 5), 0); // lowering never goes below 0
  assert.equal(mergedStock(3, 7, undefined), 7); // an older page: as typed
  // the wizard: an untouched size keeps today's stock; a touched one gets the change; a new size is as typed
  const live = [{ size: "M", stock: 3 }, { size: "L", stock: 4 }];
  const wanted = [{ size: "M", stock: 5 }, { size: "L", stock: 10 }, { size: "XL", stock: 6 }];
  assert.deepEqual(mergeStockEdit(live, wanted, { M: 5, L: 4 }), [{ size: "M", stock: 3 }, { size: "L", stock: 10 }, { size: "XL", stock: 6 }]);
  assert.deepEqual(mergeStockEdit(live, wanted, null), wanted); // a new colour / an older page: as typed
});

test("restock: one atomic update with only the changed sizes", () => {
  assert.deepEqual(readStockEntry({ to: "9", from: 5 }), { to: 9, from: 5 });
  assert.deepEqual(readStockEntry(4), { to: 4, from: undefined });
  const live = [{ size: "S", stock: 1 }, { size: "M", stock: 3 }, { size: "L", stock: 2 }];
  const u = restockUpdate(["S", "M", "L", "XL"], live, { M: { to: 5, from: 5 }, L: { to: 12, from: 2 }, S: 8, XL: { to: 4, from: 0 } });
  // M not changed → untouched (the 2 sold stay sold); L +10; S as typed (older page); XL is missing from the list
  assert.deepEqual(u.inc, { "productdetails.stockBySize.$[s2].stock": 10 });
  assert.deepEqual(u.set, { "productdetails.stockBySize.$[s0].stock": 8 });
  assert.deepEqual(u.arrayFilters, [{ "s0.size": "S" }, { "s2.size": "L" }]);
  assert.deepEqual(u.missing, { XL: 4 });
  assert.throws(() => restockUpdate(["M"], live, { M: { to: -1, from: 3 } }), /Stock for M/);
});

test("restock endpoint: sends $inc for the change, never the old numbers", async () => {
  const doc = { _id: "c1", user: admin._id, productdetails: { sizes: ["M", "L"], stockBySize: [{ size: "M", stock: 3 }, { size: "L", stock: 2 }] } };
  const updates = [];
  stub(Product, "findById", () => {
    const p = Promise.resolve(doc);
    p.select = () => ({ lean: async () => ({ productdetails: { stockBySize: [{ size: "M", stock: 3 }, { size: "L", stock: 12 }] } }) });
    return p;
  });
  stub(Product, "updateOne", async (filter, update, opts) => {
    updates.push({ filter, update, opts });
    return { matchedCount: 1 };
  });
  const r = await call(setColourStock, { params: { id: "64b7f0c2a1b2c3d4e5f60719" }, user: admin, body: { stockBySize: { M: { to: 5, from: 5 }, L: { to: 12, from: 2 } } } });
  assert.equal(r.status, 200);
  assert.deepEqual(updates[0].update, { $inc: { "productdetails.stockBySize.$[s1].stock": 10 } });
  assert.deepEqual(updates[0].opts, { arrayFilters: [{ "s1.size": "L" }] });
  assert.ok(!JSON.stringify(updates).includes('"stock":5')); // M is never written back
  assert.deepEqual(r.body.stockBySize[0], { size: "M", stock: 3 });
});

test("delete: a live product or a Studio tee is refused; a hidden, never-ordered one is deleted", async () => {
  assert.match(deleteRefusal([{ isHidden: false }]), /live in the shop/);
  assert.match(deleteRefusal([{ isHidden: true, readyDesign: "x" }]), /Studio/);
  assert.equal(deleteRefusal([{ isHidden: true }, { isHidden: true }]), "");

  let deleted = 0;
  stub(Order, "exists", async () => null);
  stub(Product, "deleteMany", async () => {
    deleted++;
  });
  stub(Product, "find", found([{ _id: "a", isHidden: false }]));
  let r = await call(deleteGroup, { params: { groupId: "g1" }, user: admin });
  assert.equal(r.error?.status, 409);
  assert.equal(deleted, 0);

  stub(Product, "find", found([{ _id: "a", isHidden: true, readyDesign: "d1" }]));
  r = await call(deleteGroup, { params: { groupId: "g1" }, user: admin });
  assert.equal(r.error?.status, 409);
  assert.equal(deleted, 0);

  stub(Product, "find", found([{ _id: "a", isHidden: true }]));
  r = await call(deleteGroup, { params: { groupId: "g1" }, user: admin });
  assert.equal(r.status, 200);
  assert.equal(deleted, 1);
});

test("wizard save: a Studio tee's product is not rewritten from Ready-made", async () => {
  stub(Product, "find", () => Promise.resolve([{ _id: "a", readyDesign: "d1", productdetails: {} }]));
  const r = await call(saveGroup, { params: { groupId: "g1" }, user: admin, body: { data: "{}" } });
  assert.equal(r.error?.status, 409);
  assert.match(r.error.message, /Studio/);
});
