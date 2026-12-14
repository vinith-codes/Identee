// (14 Dec 2026, review group sb, LOW findings) orders, invoices, cart, coupons, subscriptions, dashboard, delivery
// wallet and FedEx routes. No database: models are stubbed (see moneyFixes.test.mjs / medium-sb.test.mjs).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import Order from "../models/orderModel.js";
import User from "../models/userModel.js";
import Counter from "../models/counterModel.js";
import BillingInvoice from "../models/billingInvoiceModel.js";
import Offer from "../models/OfferModel.js";
import { forCustomer } from "../services/orderCancel.js";
import { cartAfterOrder } from "../services/orderPlacement.js";

process.env.RAZORPAY_KEY_ID ||= "rzp_test_fake";
process.env.RAZORPAY_KEY_SECRET ||= "fake";
const orders = await import("../controllers/orderControler.js");
const offers = await import("../controllers/offerController.js");
const dashboard = await import("../controllers/dashboardController.js");
const wallet = await import("../controllers/transactionController.js");
const delivery = await import("../controllers/deliveryController.js");
const subscriptions = await import("../controllers/subscriptionController.js");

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
const fakeRes = () => ({ code: 200, body: null, headers: {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader(k, v) { this.headers[k] = v; }, set() {} });
const run = async (handler, req = {}) => {
  const res = fakeRes();
  let failed;
  await handler({ query: {}, params: {}, body: {}, user: { _id: "u1", isAdmin: true }, ...req }, res, (e) => (failed = e));
  if (failed) throw Object.assign(failed, { res });
  return res;
};
// a query that can be .populate()d / .select()ed / .sort()ed / .limit()ed and awaited
const q = (value) => ({ populate() { return this; }, select() { return this; }, sort() { return this; }, limit() { return this; }, then: (ok, bad) => Promise.resolve(value).then(ok, bad) });
const ID = "64b7f0c2a1b2c3d4e5f60718";
const ID2 = "64b7f0c2a1b2c3d4e5f60719";
const routeNames = (router, path, method) =>
  router.stack.filter((l) => l.route?.path === path && (!method || l.route.methods[method])).flatMap((l) => l.route.stack.map((s) => s.handle.name));

// ---- A10: GET /api/orders/:id with a malformed id is "not found", not a 500 ----
test("order page: a malformed id answers 404 without asking the database", async () => {
  stub(Order, "findById", () => assert.fail("no lookup"));
  await assert.rejects(run(orders.getOrderById, { params: { id: "not-an-id" } }), (e) => e.res.code === 404);
});

// ---- A3: status undo is forgotten by every other status / payment change ----
const doc = (fields) => ({ ...fields, saves: 0, async save() { this.saves += 1; return this; } });
const undo = () => ({ from: "CREATED", at: new Date(), autoPaid: false });

test("Mark delivered and Mark paid forget the last status change's Undo", async () => {
  let o = doc({ orderStatus: "CONFIRMED", paymentMethod: "COD", isPaid: false, statusUndo: undo() });
  stub(Order, "findById", async () => o);
  await run(orders.updateOrderToDelivered, { params: { id: ID } });
  assert.equal(o.orderStatus, "DELIVERED");
  assert.equal(o.isPaid, true);
  assert.equal(o.statusUndo, undefined);
  assert.equal(o.saves, 1);

  o = doc({ orderStatus: "CREATED", isPaid: false, statusUndo: undo() });
  await run(orders.updateOrderToPaid, { params: { id: ID } });
  assert.equal(o.orderStatus, "CONFIRMED");
  assert.equal(o.statusUndo, undefined);
});

test("assigning a delivery person forgets the Undo; the delivery person's return keeps its reason", async () => {
  const o = doc({ orderStatus: "CONFIRMED", statusUndo: undo() });
  stub(Order, "findById", () => q(o));
  stub(User, "findById", () => q({ isDelivery: true }));
  await run(orders.assignOrderToDeliveryPerson, { params: { id: ID }, body: { deliveryPersonId: ID2 } });
  assert.equal(o.orderStatus, "PACKED");
  assert.equal(o.statusUndo, undefined);

  const d = doc({ orderStatus: "DELIVERED", deliveryPerson: "u1", statusUndo: undo() });
  stub(Order, "findById", async () => d);
  await run(orders.markOrderAsReturned, { params: { id: ID }, body: { returnReason: "Wrong size" } });
  assert.equal(d.returnReason, "Wrong size");
  assert.equal(d.statusUndo, undefined);
  assert.ok(Order.schema.path("returnReason"), "returnReason is kept by the schema");
});

// ---- A10: filters from the address bar are plain text ----
test("orders list: ?status[$ne]=x is not used as a database operator", async () => {
  let asked;
  stub(Order, "find", (f) => ((asked = f), q([])));
  await run(orders.GetOrders, { query: { status: { $ne: "x" } } });
  assert.equal(asked.orderStatus, undefined);
  await run(orders.GetOrders, { query: { status: "PACKED" } });
  assert.equal(asked.orderStatus, "PACKED");

  stub(Order, "find", (f) => ((asked = f), q([])));
  await run(orders.getTransactions, { query: { paymentType: { $ne: "COD" } } });
  assert.equal(asked.paymentMethod, undefined);
});

// ---- F8 / A10: two "Generate invoice" clicks take ONE invoice number ----
const items = [{ name: "Tee", qty: 1, price: 699, size: "M" }];

test("invoice: the request that claims the order takes the number; it saves only while there is no invoice", async () => {
  const o = { _id: ID, orderItems: items, shippingAddress: {}, user: { name: "A", email: "a@x.in" }, totalPrice: 699, invoiceDetails: null };
  stub(Order, "findById", () => q(o));
  let claim;
  stub(Order, "findOneAndUpdate", async (filter, update) => ((claim = { filter, update }), { _id: ID }));
  let counted = 0;
  stub(Counter, "findByIdAndUpdate", async (id) => (counted++, assert.match(id, /^invoice-\d{4}$/), { seq: 42 }));
  let saved;
  stub(Order, "updateOne", async (filter, update) => ((saved = { filter, update }), { modifiedCount: 1 }));

  const res = await run(orders.generateInvoice, { params: { id: ID } });
  assert.equal(claim.filter.invoiceDetails, null);
  assert.ok(claim.update.$set.invoiceClaimedAt instanceof Date);
  assert.equal(counted, 1);
  assert.match(res.body.invoiceNumber, /^IDT-\d{4}-000042$/);
  assert.deepEqual(saved.filter, { _id: ID, invoiceDetails: null });
  assert.equal(saved.update.$set.invoiceDetails.invoiceNumber, res.body.invoiceNumber);
  assert.deepEqual(saved.update.$unset, { invoiceClaimedAt: 1 });
});

test("invoice: a second click while the first is making it takes NO number (it gets the invoice, or 'wait')", async () => {
  const blank = { _id: ID, orderItems: items, invoiceDetails: null };
  const made = { _id: ID, isPaid: true, orderStatus: "CONFIRMED", invoiceDetails: { invoiceNumber: "IDT-2026-000042" } };
  let calls = 0;
  stub(Order, "findById", () => q(calls++ === 0 ? blank : made));
  stub(Order, "findOneAndUpdate", async () => null); // the other request holds the claim
  stub(Counter, "findByIdAndUpdate", async () => assert.fail("no invoice number may be taken"));
  const res = await run(orders.generateInvoice, { params: { id: ID } });
  assert.equal(res.body.invoiceNumber, "IDT-2026-000042");
  assert.equal(res.body.paymentStatus, "Paid");

  orders.invoiceWait.ms = 1;
  stub(Order, "findById", () => q(blank)); // still being made after the short wait
  await assert.rejects(run(orders.generateInvoice, { params: { id: ID } }), (e) => e.res.code === 409 && /being made/.test(e.message));
});

// ---- A2: billing invoices ----
test("billing invoice: the save hook takes no `next`, and uses its own counter (not the IDT one)", async () => {
  const hooks = BillingInvoice.schema.s.hooks._pres.get("save") || [];
  const mine = hooks.find((h) => String(h.fn).includes("billing-invoice"));
  assert.ok(mine, "the numbering hook");
  assert.equal(mine.fn.length, 0);
  let asked;
  stub(Counter, "findByIdAndUpdate", async (id) => ((asked = id), { seq: 3 }));
  const self = { isNew: true };
  await mine.fn.call(self, {}); // Mongoose 9 passes the options here — not a callback
  assert.match(asked, /^billing-invoice-\d{4}$/);
  assert.match(self.invoiceNumber, /^BILL-\d{4}-0003$/);
});

test("billing invoice: no items is a 400, not a crash", async () => {
  await assert.rejects(run(orders.createBillingInvoice, { body: { items: "x" } }), (e) => e.res.code === 400);
});

// ---- A6: paying for the cart takes out only the lines that were in the order ----
test("cart after an order: only the ordered cart lines are removed; an old quote empties it as before", () => {
  assert.deepEqual(cartAfterOrder([{ cartLine: "a" }, { cartLine: "b" }]), { $pull: { cartItems: { _id: { $in: ["a", "b"] } } } });
  assert.deepEqual(cartAfterOrder([{ name: "old quote" }]), { $set: { cartItems: [] } });
  assert.deepEqual(cartAfterOrder([{ cartLine: "a" }, {}]), { $set: { cartItems: [] } });
});

// ---- A7: the customer's copy of an order ----
test("customer's order: no print note, undo, wallet entries, delivery person or refund error", () => {
  const o = forCustomer({
    orderStatus: "CONFIRMED", totalPrice: 699, printNote: "photo is blurry, print anyway", statusUndo: { from: "CREATED" },
    transaction: [{ amount: 1 }], deliveryPerson: "d1", invoiceClaimedAt: new Date(),
    refund: { status: "failed", amount: 699, error: "BAD_REQUEST_ERROR: insufficient balance" },
  });
  for (const k of ["printNote", "statusUndo", "transaction", "deliveryPerson", "invoiceClaimedAt", "printFiles"]) assert.equal(k in o, false, k);
  assert.deepEqual(o.refund, { status: "failed", amount: 699 });
  assert.equal(o.totalPrice, 699);
});

// ---- A9 / A10: subscriptions ----
test("subscription toggle answers PATCH (the admin page's method) and PUT, admins only", async () => {
  const { default: router } = await import("../routes/subscriptionRoutes.js");
  const layer = router.stack.find((l) => l.route?.path === "/:id/toggle");
  for (const m of ["patch", "put"]) {
    const names = layer.route.stack.filter((s) => s.method === m).map((s) => s.handle.name);
    assert.equal(names.length, 3, m); // protect, adminOnly, the toggle
    assert.equal(names[1], "adminOnly", m);
  }
});

test("new subscription without a valid discount is a 400 (it was a 500)", async () => {
  const body = { title: "T", description: "D", offers: ["x"], price: 99, startDate: "2026-12-14", durationInDays: 30 };
  for (const discountPercent of [undefined, "", "abc", -1, 51]) {
    await assert.rejects(run(subscriptions.createSubscription, { body: { ...body, discountPercent } }), (e) => e.res.code === 400 && /Discount/.test(e.message), String(discountPercent));
  }
});

// ---- A10: coupons ----
test("coupon: a missing code is a 400 / 404, never a crash; the code check is rate-limited per customer", async () => {
  assert.equal(offers.cleanCode("  identee10 "), "IDENTEE10");
  assert.equal(offers.cleanCode(undefined), "");
  assert.equal(offers.cleanCode({ $ne: 1 }), "");
  stub(Offer, "findOne", async () => assert.fail("no lookup for an empty code"));
  await assert.rejects(run(offers.createOffer, { body: { offerPercentage: 10 } }), (e) => e.res.code === 400);
  await assert.rejects(run(offers.getOfferByCouponCode, { params: { couponCode: "   " } }), (e) => e.res.code === 404);

  const { default: router } = await import("../routes/offerRoutes.js");
  const layer = router.stack.find((l) => l.route?.path === "/:couponCode" && l.route.methods.get);
  assert.equal(layer.route.stack.length, 3, "protect, the limit, the check");
});

// ---- C8: dashboard latest orders ----
test("dashboard latest orders: real status, quantity and product name", async () => {
  assert.deepEqual(dashboard.getOrderStatus({ orderStatus: "DELIVERED" }), { label: "Delivered", color: "green" });
  assert.equal(dashboard.getOrderStatus({ orderStatus: "OUT_FOR_DELIVERY" }).label, "Shipped");
  assert.equal(dashboard.getOrderStatus({ orderStatus: "CANCELLED" }).label, "Cancelled");
  stub(Order, "find", () =>
    q([{ _id: ID, orderStatus: "PACKED", totalPrice: 1398, user: { name: "A" }, orderItems: [{ name: "Oversized Tee — Custom Design", qty: 2, price: 1398, image: "/m.png" }] }]),
  );
  const res = await run(dashboard.getLatestOrders);
  const [row] = res.body;
  assert.equal(row.status.label, "Packed");
  assert.deepEqual(row.orderItems[0], { productName: "Oversized Tee — Custom Design", productImage: ["/m.png"], productPrice: 699, quantity: 2, productId: null });
});

// ---- A5 / C3: FedEx endpoints ----
test("FedEx endpoints are admin-only; rates without an address are a 400", async () => {
  const { default: router } = await import("../routes/deliveryRoutes.js");
  for (const path of ["/shipmentrates", "/createShipment"]) assert.ok(routeNames(router, path).includes("admin"), path);
  await assert.rejects(run(delivery.shipmentrates, { body: { productId: ID } }), (e) => e.res.code === 400);
});

// ---- C2: delivery wallet ----
test("wallet: amounts must be positive numbers", () => {
  assert.equal(wallet.walletAmount(500), 500);
  assert.equal(wallet.walletAmount("250.5"), 250.5);
  for (const bad of [-500, 0, "abc", null, undefined, true, { $gt: 0 }, 5_000_000]) assert.equal(wallet.walletAmount(bad), null, String(bad));
});

test("wallet: a deposit is approved once; a negative request is refused; admin-only routes", async () => {
  const tx = { _id: ID2, type: "deposit", status: "approved", amount: 500, deliveryPerson: "d1" };
  stub(Order, "findById", async () => ({ transaction: { id: () => tx } }));
  stub(Order, "updateOne", async () => assert.fail("already approved: nothing written"));
  await assert.rejects(run(wallet.confirmDeposit, { params: { orderId: ID, transactionId: ID2 } }), (e) => e.res.code === 409);

  tx.status = "pending"; // a double click: the other click settled it first
  stub(Order, "updateOne", async () => ({ modifiedCount: 0 }));
  stub(User, "findById", async () => assert.fail("no balance change"));
  await assert.rejects(run(wallet.confirmDeposit, { params: { orderId: ID, transactionId: ID2 } }), (e) => e.res.code === 409);

  await assert.rejects(run(wallet.requestDeposit, { body: { orderId: ID, amount: -500 }, user: { _id: "d1" } }), (e) => e.res.code === 400);
  stub(Order, "findById", async () => ({ deliveryPerson: null })); // no delivery person on the order: 403, not a crash
  await assert.rejects(run(wallet.requestDeposit, { body: { orderId: ID, amount: 500 }, user: { _id: "d1" } }), (e) => e.res.code === 403);

  const { default: router } = await import("../routes/transactionRoutes.js");
  for (const l of router.stack.filter((x) => x.route?.path.startsWith("/admin/"))) {
    const names = l.route.stack.map((s) => s.handle.name);
    assert.ok(names.includes("admin") && !names.includes("adminOrSeller"), l.route.path);
  }
});
