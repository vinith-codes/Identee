// (14 Dec 2026, review group sb) Money and privacy fixes on orders:
// - a failed out-of-stock refund is recorded (FAILED), the customer is told the truth and the shop is emailed (A2);
// - cancelled/refunded and returned orders are not income (A6);
// - the dashboard's "Week" keeps one cut-off for every order, and revenue leaves out cancelled orders (C7);
// - an invoice shows today's Paid/Unpaid/Refunded, not the state when it was made (F1);
// - orders, invoices and income are admin-only — no longer open to sellers (F5).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import Order from "../models/orderModel.js";
import PendingCheckout from "../models/pendingCheckoutModel.js";
import { EARNED, invoicePaymentStatus, liveInvoice } from "../utils/sbOrderMoney.js";
import { periodStart, periodQuery, SOLD } from "../controllers/dashboardController.js";

// the order controller and routes make a Razorpay client as they load, which needs a key (a fake one: nothing is sent)
process.env.RAZORPAY_KEY_ID ||= "rzp_test_fake";
process.env.RAZORPAY_KEY_SECRET ||= "fake";
const orders = await import("../controllers/orderControler.js");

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
const fakeRes = () => ({ code: 200, body: null, headers: {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader(k, v) { this.headers[k] = v; } });
const run = async (handler, req = {}) => {
  const res = fakeRes();
  let failed;
  await handler({ query: {}, params: {}, body: {}, ...req }, res, (e) => (failed = e));
  if (failed) throw failed;
  return res;
};

// ---- A2: a failed refund after the order couldn't be placed ----
const pendingCheckout = () => ({ razorpayOrderId: "order_X", amountPaise: 79900, user: "u1", status: "PLACING", saves: 0, async save() { this.saves += 1; } });

test("refund failed: marked FAILED, the customer is NOT told it was refunded, the shop is emailed", async () => {
  const p = pendingCheckout();
  const told = [];
  const gateway = { payments: { refund: async () => Promise.reject({ statusCode: 400, error: { description: "The refund could not be processed" } }) } };
  const msg = await orders.refundCheckout(p, "pay_1", "Only 0 left of Black / L", { gateway, tellShop: async (x) => told.push(x) });
  assert.equal(p.status, "FAILED");
  assert.equal(p.saves, 1);
  assert.doesNotMatch(msg, /has been refunded/);
  assert.match(msg, /couldn't refund your payment automatically/);
  assert.equal(told.length, 1);
  assert.deepEqual({ ...told[0] }, { razorpayOrderId: "order_X", paymentId: "pay_1", amount: 799, user: "u1", reason: "Only 0 left of Black / L", error: "The refund could not be processed" });
});

test("refund worked: REFUNDED, the customer is told so, no shop email", async () => {
  const p = pendingCheckout();
  let asked;
  const gateway = { payments: { refund: async (id, body) => ((asked = { id, body }), { id: "rfnd_1" }) } };
  const msg = await orders.refundCheckout(p, "pay_1", "Out of stock", { gateway, tellShop: async () => assert.fail("no email") });
  assert.deepEqual(asked, { id: "pay_1", body: { amount: 79900 } });
  assert.equal(p.status, "REFUNDED");
  assert.equal(msg, "Out of stock. Your payment has been refunded.");
});

test("refund failed: a later confirmation (Check again / webhook) gets the same answer, places nothing", async () => {
  stub(PendingCheckout, "findById", async () => ({ status: "FAILED", failureReason: "Out of stock. We couldn't refund your payment automatically, so we'll refund it to you within 2 working days." }));
  await assert.rejects(orders.outcomeOf("pc1", { waitMs: 1, tries: 2 }), (e) => e.status === 409 && /within 2 working days/.test(e.message));
});

// ---- A6: income leaves out cancelled / returned orders ----
test("income by city, income by PIN and paid transactions leave out cancelled and returned orders", async () => {
  assert.deepEqual(EARNED, { orderStatus: { $nin: ["CANCELLED", "RETURN_COMPLETED"] } });
  let asked;
  stub(Order, "find", async (f) => ((asked = f), [{ totalPrice: 699, shippingAddress: { city: "Chennai" } }]));
  const res = await run(orders.incomebycity);
  assert.deepEqual(asked.orderStatus, EARNED.orderStatus);
  assert.equal(asked.isPaid, true);
  assert.equal(res.body.totalIncome, "Rs.699");

  stub(Order, "aggregate", async (pipeline) => ((asked = pipeline[0].$match), []));
  await run(orders.getIncomeByPincode);
  assert.deepEqual(asked.orderStatus, EARNED.orderStatus);

  stub(Order, "find", (f) => ((asked = f), { select: async () => [] }));
  await run(orders.getTransactions, { query: { status: "Paid" } });
  assert.equal(asked.isPaid, true);
  assert.deepEqual(asked.orderStatus, EARNED.orderStatus);
  await run(orders.getTransactions, { query: {} }); // the full list still shows every order
  assert.equal(asked.orderStatus, undefined);
});

// ---- C7: dashboard periods and revenue ----
test("dashboard Week: one cut-off 7 days back, the same for every order", () => {
  const now = new Date(2026, 11, 14, 15, 30);
  const week = periodStart("Week", now);
  assert.equal(now - week, 7 * 24 * 3600 * 1000);
  assert.equal(periodStart("Week", now).getTime(), week.getTime()); // asking again doesn't move it
  assert.equal(now.getTime(), new Date(2026, 11, 14, 15, 30).getTime()); // "now" itself is left alone
  assert.deepEqual(periodStart("Day", now), new Date(2026, 11, 14));
  assert.deepEqual(periodStart("Month", now), new Date(2026, 11, 1));
  assert.deepEqual(periodStart("Year", now), new Date(2026, 0, 1));
  assert.equal(periodStart(undefined, now), null);
  assert.deepEqual(periodQuery("Week", {}, now).createdAt, { $gte: week });
  assert.equal(periodQuery("all", {}, now).createdAt, undefined);
  assert.deepEqual(periodQuery("Week", {}, now).isTest, { $ne: true }); // test orders stay out
});

test("dashboard revenue: cancelled/returned and unpaid online orders are left out; cash on delivery counts", async () => {
  assert.deepEqual(SOLD.orderStatus, EARNED.orderStatus);
  assert.deepEqual(SOLD.$or, [{ isPaid: true }, { paymentMethod: "COD" }]);
  const { getRevenueData } = await import("../controllers/dashboardController.js");
  let asked;
  stub(Order, "find", async (f) => ((asked = f), [{ createdAt: new Date(), totalPrice: 799 }]));
  const res = await run(getRevenueData, { query: { filter: "Week" } });
  assert.deepEqual(asked.orderStatus, EARNED.orderStatus);
  assert.ok(asked.createdAt.$gte instanceof Date);
  assert.equal(res.body[0].value, 799);
});

// ---- F1: the invoice's payment state is today's ----
const invoice = { invoiceNumber: "IDT-2026-000007", paymentStatus: "Unpaid", orderStatus: "CONFIRMED", orderItems: [{ name: "Tee", lineTotal: 699 }], pricing: { totalPrice: 799 } };

test("invoice: a cash-on-delivery invoice made before delivery says PAID once it is paid", () => {
  const live = liveInvoice({ isPaid: true, orderStatus: "DELIVERED", invoiceDetails: invoice });
  assert.equal(live.paymentStatus, "Paid");
  assert.equal(live.orderStatus, "DELIVERED");
  assert.equal(live.invoiceNumber, "IDT-2026-000007"); // number, items and prices stay as made
  assert.deepEqual(live.orderItems, invoice.orderItems);
  assert.equal(invoice.paymentStatus, "Unpaid"); // the saved copy isn't changed
});

test("invoice: refunded, cancelled-unpaid and still-unpaid orders", () => {
  assert.equal(invoicePaymentStatus({ isPaid: true, orderStatus: "CANCELLED", refund: { status: "processed" } }), "Refunded");
  assert.equal(invoicePaymentStatus({ isPaid: true, orderStatus: "CANCELLED", refund: { status: "pending" } }), "Refunded");
  assert.equal(invoicePaymentStatus({ isPaid: true, orderStatus: "CANCELLED", refund: { status: "failed" } }), "Paid"); // money not back yet
  assert.equal(invoicePaymentStatus({ isPaid: false, orderStatus: "CANCELLED" }), "Cancelled");
  assert.equal(invoicePaymentStatus({ isPaid: false, orderStatus: "PACKED" }), "Unpaid");
  assert.equal(liveInvoice({ isPaid: true, invoiceDetails: null }), null);
});

test("invoice page: an invoice made earlier comes back with today's payment state", async () => {
  const order = { isPaid: true, orderStatus: "DELIVERED", invoiceDetails: invoice };
  const q = { populate() { return this; }, then: (ok) => ok(order) };
  stub(Order, "findById", () => q);
  const res = await run(orders.generateInvoice, { params: { id: "o1" } });
  assert.equal(res.body.paymentStatus, "Paid");
  assert.equal(res.body.invoiceNumber, "IDT-2026-000007");
});

// ---- F5: admin-only ----
test("orders, invoices, income and transactions are admin-only (sellers get 403)", async () => {
  const { default: router } = await import("../routes/orderRoutes.js");
  const guarded = ["/", "/admin/invoices", "/admin/order/:id/invoice/email", "/status-count", "/transactions", "/undelivered", "/admin/incomebycity", "/admin/incomebypincode", "/billinginvoice", "/invoice/:invoiceNumber"];
  for (const path of guarded) {
    const layers = router.stack.filter((l) => l.route?.path === path);
    assert.ok(layers.length, path);
    for (const l of layers) {
      const names = l.route.stack.map((s) => s.handle.name);
      if (path === "/" && l.route.methods.post) continue; // placing an order: any logged-in customer
      assert.ok(names.includes("admin"), `${path}: ${names}`);
      assert.ok(!names.includes("adminOrSeller"), path);
    }
  }
  // and the "admin" check really turns a seller away
  const admin = router.stack.find((l) => l.route?.path === "/admin/invoices").route.stack.find((s) => s.handle.name === "admin").handle;
  const res = fakeRes();
  assert.throws(() => admin({ user: { isSeller: true } }, res, () => assert.fail("let through")), /Not authorized as Admin/);
  assert.equal(res.code, 403);
  let passed = false;
  admin({ user: { isAdmin: true, isSeller: true } }, fakeRes(), () => (passed = true)); // an admin who also sells: still in
  assert.equal(passed, true);
});
