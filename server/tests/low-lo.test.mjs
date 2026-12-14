// (14 Dec 2026) Group lo of the review's LOW fixes (the leftovers):
// - FedEx: no tokens / ids / addresses in the log, only FedEx's error codes;
// - the cart sends each product's stock per size (the cart page caps + with it);
// - gender: no "Male" default, and "Prefer not to say" (empty) clears a saved one;
// - the invoice PDF page: every customer/admin text is escaped;
// - review votes: helpfulBy / notHelpfulBy are in the model, and public product lists leave them out;
// - waitlist "Send": failed addresses are remembered and skipped (an hour, or for good after 3 tries);
// - flat shipping: an empty charge box is refused (it used to save ₹0).
// No server, no database: model calls are stubbed.
process.env.EMAIL_HOST = "127.0.0.1"; // a mailer that checks its connection on import: let it fail at once
process.env.EMAIL_PORT = "9";
process.env.FILE_STORAGE = "local";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-only-secret";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import User from "../models/userModel.js";
import Product, { REVIEW_VOTERS_HIDDEN } from "../models/productModel.js";
import Waitlist from "../models/waitlistModel.js";
import shippingCosts from "../models/shippingcostModel.js";
import { updateUserProfile, getCart, getUserByID } from "../controllers/userControler.js";
import { getProducts } from "../controllers/productControler.js";
import { buildInvoiceHtml } from "../utils/generateInvoicePdf.js";
import { fedexErrorCodes } from "../services/Fedextoken.js";
import { sendableNow, sendBatch, sendSummary } from "../controllers/waitlistController.js";
import { updateFlatShipping } from "../controllers/shippingControler.js";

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

// run an express handler and collect what it answered or threw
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

/* ---------- FedEx logs ---------- */
test("FedEx: only the error codes are kept from a failed call — no token, account or address", () => {
  const err = {
    message: "Request failed",
    response: { status: 400, data: { errors: [{ code: "ACCOUNT.NUMBER.INVALID", message: "Account 123456789 for Ravi, 12 Main St" }], transactionId: "t1" } },
  };
  assert.equal(fedexErrorCodes(err), "ACCOUNT.NUMBER.INVALID");
  assert.equal(fedexErrorCodes(new Error("socket hang up")), "");
});

test("FedEx: the service files no longer print the token, client id, account number or the request", async () => {
  const fs = await import("node:fs");
  const ship = fs.readFileSync(new URL("../services/FedexShipment.js", import.meta.url), "utf8");
  const token = fs.readFileSync(new URL("../services/Fedextoken.js", import.meta.url), "utf8");
  assert.doesNotMatch(ship, /console\.log/);
  assert.doesNotMatch(token, /console\.log/);
  assert.doesNotMatch(token, /console\.\w+\([^)]*FEDEX_(CLIENT_ID|ACCOUNT_NUMBER)/);
});

/* ---------- cart stock ---------- */
test("cart: each product comes with its stock per size", async () => {
  const asked = [];
  const chain = { populate(path, fields) { asked.push([path, fields]); return this; }, then: (ok) => ok({ cartItems: [] }) };
  stub(User, "findById", () => chain);
  const out = await run(getCart, { user: { _id: ID() } });
  assert.equal(out.error, null);
  const product = asked.find(([p]) => p === "cartItems.product");
  assert.match(product[1], /productdetails\.stockBySize/);
});

test("admin user details: the customer record is not printed to the log", async () => {
  const logged = [];
  stub(console, "log", (...a) => logged.push(a));
  stub(User, "findById", () => ({ select: async () => ({ _id: "u1", email: "a@b.in" }) }));
  const out = await run(getUserByID, { params: { id: "u1" } });
  assert.equal(out.body.email, "a@b.in");
  assert.equal(logged.length, 0);
});

/* ---------- gender ---------- */
test("gender: a new account has none (it used to be Male); empty is allowed", () => {
  const u = new User({ name: "A", email: "a@b.in" });
  assert.equal(u.gender, undefined);
  u.gender = "";
  assert.equal(u.validateSync()?.errors?.gender, undefined);
  u.gender = "Robot";
  assert.ok(u.validateSync()?.errors?.gender);
});

const fakeUser = (extra) => ({
  _id: ID(),
  name: "Asha",
  email: "a@b.in",
  addresses: [],
  profilePicture: "",
  ...extra,
  async save() {
    return this;
  },
});

test("profile: 'Prefer not to say' (empty) clears a saved gender; not sending it keeps it", async () => {
  const user = fakeUser({ gender: "Male" });
  stub(User, "findById", async () => user);
  let out = await run(updateUserProfile, { user: { _id: user._id }, body: { name: "Asha", gender: "" } });
  assert.equal(out.error, null);
  assert.equal(user.gender, undefined);

  user.gender = "Female";
  out = await run(updateUserProfile, { user: { _id: user._id }, body: { name: "Asha" } });
  assert.equal(out.error, null);
  assert.equal(user.gender, "Female");

  out = await run(updateUserProfile, { user: { _id: user._id }, body: { gender: "Other" } });
  assert.equal(user.gender, "Other");
});

/* ---------- invoice HTML ---------- */
test("invoice: customer and item text is escaped (no tags reach the server's Chrome)", () => {
  const html = buildInvoiceHtml(
    {
      invoiceNumber: "INV-1",
      customer: { name: "<script>x()</script>", email: "a@b.in", phone: "98" },
      shippingAddress: { doorNo: "1", street: '<iframe src="http://127.0.0.1:27017">', city: "Tirupur", state: "TN", pin: 641602 },
      orderItems: [{ name: "<b>Tee</b>", size: "M<", qty: 1, unitPrice: 699, lineTotal: 699, image: 'x" onerror="y' }],
      coupon: { code: "<i>C</i>" },
      pricing: { subtotal: 699, totalPrice: 699, discountAmount: 10, shippingPrice: 0 },
      paymentMethod: "<u>COD</u>",
      paymentStatus: "Paid",
    },
    null,
    "<em>Sign</em>",
  );
  for (const bad of ["<script>", "<iframe", "<b>Tee", "<i>C", "<u>COD", "<em>", 'onerror="y"']) assert.ok(!html.includes(bad), bad);
  assert.ok(html.includes("&lt;script&gt;x()&lt;/script&gt;"));
  assert.ok(html.includes("&lt;iframe src=&quot;http://127.0.0.1:27017&quot;&gt;"));
});

/* ---------- review voters ---------- */
test("reviews: helpfulBy / notHelpfulBy are model fields, and public product lists leave them out", async () => {
  const reviews = Product.schema.path("reviews").schema;
  assert.ok(reviews.path("helpfulBy"));
  assert.ok(reviews.path("notHelpfulBy"));
  assert.equal(REVIEW_VOTERS_HIDDEN, "-reviews.helpfulBy -reviews.notHelpfulBy");
  let selected = null;
  const chain = {
    select(s) {
      selected = s;
      return this;
    },
    sort() {
      return this;
    },
    lean: async () => [],
  };
  stub(Product, "find", () => chain);
  const out = await run(getProducts, { query: {}, user: null });
  assert.equal(out.error, null);
  assert.equal(selected, REVIEW_VOTERS_HIDDEN);
});

/* ---------- waitlist ---------- */
test("waitlist: only rows not failed in the last hour and not failed 3 times are picked", () => {
  const now = Date.UTC(2026, 11, 14, 12);
  const f = sendableNow(now);
  assert.equal(f.notifiedAt, null);
  assert.deepEqual(f.failCount, { $not: { $gte: 3 } });
  assert.deepEqual(f.$or, [{ lastFailedAt: null }, { lastFailedAt: { $lt: new Date(now - 3600000) } }]);
});

test("waitlist: a failure is counted on its row; a success marks it told", async () => {
  const updates = [];
  stub(Waitlist, "updateOne", async (q, u) => updates.push([q, u]));
  stub(console, "error", () => {});
  const row = (email) => ({ _id: email, email, notifiedAt: null, async save() { this.saved = true; } });
  const rows = [row("bad@x.in"), row("ok@x.in")];
  const r = await sendBatch(rows, async (e) => {
    if (e.email.startsWith("bad")) throw new Error("rejected");
  });
  assert.deepEqual(r, { sent: 1, failed: 1, stoppedEarly: false });
  assert.equal(updates.length, 1);
  assert.equal(updates[0][0]._id, "bad@x.in");
  assert.deepEqual(updates[0][1].$inc, { failCount: 1 });
  assert.ok(updates[0][1].$set.lastFailedAt instanceof Date);
  assert.ok(rows[1].notifiedAt instanceof Date && rows[1].saved);
});

test("waitlist: when the first 5 all fail (email settings), the click stops early", async () => {
  stub(Waitlist, "updateOne", async () => {});
  stub(console, "error", () => {});
  const rows = Array.from({ length: 12 }, (_, i) => ({ _id: i, email: `p${i}@x.in`, async save() {} }));
  let tried = 0;
  const r = await sendBatch(rows, async () => {
    tried += 1;
    throw new Error("auth failed");
  });
  assert.equal(tried, 5);
  assert.equal(r.stoppedEarly, true);
});

test("waitlist: the admin is told how many were skipped", () => {
  const m = sendSummary({ sent: 3, failed: 1, left: 0, skipped: 4, givenUp: 2, stoppedEarly: false });
  assert.match(m, /3 emails sent, 1 couldn't be sent\./);
  assert.match(m, /4 addresses were skipped/);
  assert.match(m, /2 failed 3 times/);
  assert.doesNotMatch(m, /Everyone/);
  assert.match(sendSummary({ sent: 2, failed: 0, left: 0, skipped: 0, givenUp: 0 }), /Everyone on the list has been told/);
});

/* ---------- flat shipping ---------- */
test("flat shipping: an empty charge is refused (it used to save ₹0); 0 typed on purpose still works", async () => {
  let wrote = null;
  stub(shippingCosts, "findOneAndUpdate", async (q, u) => (wrote = u));
  const res = () => {
    const out = {};
    return { out, status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
  };
  let r = res();
  await updateFlatShipping({ body: { flatRate: "", freeFromPieces: 3 } }, r);
  assert.equal(r.out.status, 400);
  assert.equal(wrote, null);
  r = res();
  await updateFlatShipping({ body: { flatRate: 0, freeFromPieces: 3 } }, r);
  assert.equal(wrote.flatRate, 0);
});
