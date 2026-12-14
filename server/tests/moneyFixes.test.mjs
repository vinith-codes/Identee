// (14 Dec 2026) The money fixes from the line-by-line review:
// - a coupon the admin switched off is refused at checkout;
// - a copy of a shop tee costs the shop tee's own price when the admin set one;
// - a customer's save keeps a print copy (printSrc) only when it is already known for that picture;
// - buying a subscription is switched off;
// - a design changed or deleted while paying is caught when the payment comes back.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import Offer from "../models/OfferModel.js";
import ReadyDesign from "../models/readyDesignModel.js";
import Customization from "../models/customizationModel.js";
import { validateCoupon } from "../services/checkoutService.js";
import { shopTeeBasePrice } from "../utils/shopRules.js";
import { keepKnownPrintCopies } from "../controllers/customizationController.js";
import { designFingerprints, designsChanged } from "../utils/designFingerprint.js";

// stand-in database answers, put back after every test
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
// Model.findById(..).select(..).lean() / Model.find(..).select(..).lean() → value
const chain = (value) => () => ({ select: () => ({ lean: async () => value }) });

const day = 24 * 3600 * 1000;
const coupon = (extra) => ({ code: "IDENTEE10", isActive: true, startDate: new Date(Date.now() - day), expiryDate: new Date(Date.now() + day), maxUsage: 0, usedCount: 0, onePerCustomer: false, usedBy: [], ...extra });
const buyer = { _id: "64b7f0c2a1b2c3d4e5f60718" };

test("coupon: a switched-off coupon is refused at checkout; a switched-on one still works", async () => {
  stub(Offer, "findOne", async () => coupon({ isActive: false }));
  await assert.rejects(validateCoupon("IDENTEE10", buyer), /not active/);
  stub(Offer, "findOne", async () => coupon());
  assert.equal((await validateCoupon("identee10", buyer)).code, "IDENTEE10");
  stub(Offer, "findOne", async () => coupon({ isActive: undefined })); // older coupons without the setting: on
  assert.ok(await validateCoupon("IDENTEE10", buyer));
});

test("shop tee price: the admin's own price wins; none set = the garment's price", async () => {
  const garment = { basePrice: 699 };
  stub(ReadyDesign, "findById", chain({ priceInr: 799 }));
  assert.equal(await shopTeeBasePrice("x", garment), 799);
  stub(ReadyDesign, "findById", chain({ priceInr: 599 }));
  assert.equal(await shopTeeBasePrice("x", garment), 599);
  stub(ReadyDesign, "findById", chain({ priceInr: 0 }));
  assert.equal(await shopTeeBasePrice("x", garment), 699);
  stub(ReadyDesign, "findById", chain(null)); // the shop tee is gone
  assert.equal(await shopTeeBasePrice("x", garment), 699);
  assert.equal(await shopTeeBasePrice(null, garment), 699);
});

const art = "/uploads/art/free-lion.png";
const mine = "/uploads/designs/my-photo.jpg";
const fourK = "/uploads/print-pictures/lion-4k.webp";

test("print copy: a new design keeps none (customers never make print copies)", async () => {
  const els = [{ type: "image", src: art, printSrc: mine, printW: 4000 }, { type: "text", text: "HI" }];
  await keepKnownPrintCopies(els);
  assert.equal(els[0].printSrc, undefined);
  assert.equal(els[0].printW, undefined);
  assert.equal(els[0].src, art);
});

test("print copy: kept when this design already had it for the same picture, dropped when it is new or moved", async () => {
  const before = [{ type: "image", src: art, printSrc: fourK }];
  const kept = [{ type: "image", src: art, printSrc: fourK, printW: 4000 }];
  await keepKnownPrintCopies(kept, { before });
  assert.equal(kept[0].printSrc, fourK);
  assert.equal(kept[0].printW, 4000);
  const swapped = [{ type: "image", src: art, printSrc: mine }]; // the trick: free art shown, own upload printed
  await keepKnownPrintCopies(swapped, { before });
  assert.equal(swapped[0].printSrc, undefined);
  const moved = [{ type: "image", src: "/uploads/art/other.png", printSrc: fourK }]; // a known copy on another picture
  await keepKnownPrintCopies(moved, { before });
  assert.equal(moved[0].printSrc, undefined);
});

test("print copy: a copy of a shop tee keeps the shop tee's own print copies", async () => {
  stub(ReadyDesign, "findById", chain({ elements: [{ src: art, printSrc: fourK }] }));
  const els = [{ type: "image", src: art, printSrc: fourK }, { type: "image", src: mine, printSrc: fourK }];
  await keepKnownPrintCopies(els, { fromReady: "rd1" });
  assert.equal(els[0].printSrc, fourK);
  assert.equal(els[1].printSrc, undefined);
});

test("subscriptions: buying and confirming answer 'not on sale'", async () => {
  // the routes file makes a Razorpay client as it loads, which needs a key (a fake one: nothing is sent)
  process.env.RAZORPAY_KEY_ID ||= "rzp_test_fake";
  process.env.RAZORPAY_KEY_SECRET ||= "fake";
  const { default: subscriptionRoutes } = await import("../routes/subscriptionRoutes.js");
  for (const path of ["/confirm", "/order/:id"]) {
    const layer = subscriptionRoutes.stack.find((l) => l.route?.path === path && l.route.methods.post);
    assert.ok(layer, path);
    const handler = layer.route.stack.at(-1).handle;
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    await handler({ body: { subscriptionId: "x", razorpaySignature: "y" }, params: { id: "x" } }, res, () => {});
    assert.equal(res.code, 410, path);
    assert.match(res.body.message, /not on sale/);
  }
});

const design = (extra) => ({ _id: "d1", garmentType: "round-neck", color: "black", elements: [{ type: "text", text: "CLASS OF 2026" }], players: [], ...extra });
const lines = [{ customization: "d1" }, { product: "p1", customization: null }];

test("design check: unchanged = fine; a changed tee, colour, picture or team list, or a deleted design = caught", async () => {
  stub(Customization, "find", chain([design()]));
  const kept = await designFingerprints(lines);
  assert.deepEqual(Object.keys(kept), ["d1"]);
  assert.equal(await designsChanged(kept, lines), false);
  for (const change of [{ garmentType: "oversized-tee" }, { color: "white" }, { elements: [{ type: "text", text: "CLASS OF 2026" }, { type: "image", src: mine }] }, { players: [{ name: "Arun", number: "7", size: "L" }] }]) {
    stub(Customization, "find", chain([design(change)]));
    assert.equal(await designsChanged(kept, lines), true, JSON.stringify(change));
  }
  stub(Customization, "find", chain([])); // deleted while paying
  assert.equal(await designsChanged(kept, lines), true);
});

test("design check: a payment with no designs, or one started before this check, is never stopped", async () => {
  let asked = false;
  stub(Customization, "find", () => ((asked = true), { select: () => ({ lean: async () => [] }) }));
  assert.deepEqual(await designFingerprints([{ product: "p1" }]), {});
  assert.equal(await designsChanged(undefined, lines), false);
  assert.equal(await designsChanged({}, lines), false);
  assert.equal(asked, false);
});

// ---- (14 Dec 2026, second round) Prepare twice, a coupon used twice at once, one claim per checkout ----
import Offer2 from "../models/OfferModel.js";
import PendingCheckout from "../models/pendingCheckoutModel.js";
import Order from "../models/orderModel.js";
import { claimCoupon } from "../services/orderPlacement.js";

const fakeRazorpayKeys = () => {
  process.env.RAZORPAY_KEY_ID ||= "rzp_test_fake";
  process.env.RAZORPAY_KEY_SECRET ||= "fake";
};

test("Prepare for print: a picture already waiting or being prepared is found; a finished one is not", async () => {
  fakeRazorpayKeys();
  const { activeJobFor, _addJobForTest } = await import("../controllers/printFileController.js");
  _addJobForTest({ id: "j1", designId: "d9", index: 2, status: "queued" });
  _addJobForTest({ id: "j2", designId: "d9", index: 3, status: "done" });
  assert.equal(activeJobFor("d9", 2)?.id, "j1");
  assert.equal(activeJobFor("d9", "2")?.id, "j1"); // the index arrives as text from the page
  assert.equal(activeJobFor("d9", 3), null);
  assert.equal(activeJobFor("other", 2), null);
});

test("coupon claim: one database step with both rules; refused = 409 and no order", async () => {
  let asked;
  stub(Offer2, "findOneAndUpdate", async (filter, update) => ((asked = { filter, update }), null));
  await assert.rejects(claimCoupon("ONCE", "u1"), (e) => e.status === 409 && /already been used/.test(e.message));
  const rules = JSON.stringify(asked.filter);
  assert.ok(rules.includes('"onePerCustomer":false') && rules.includes('"usedBy":{"$ne":"u1"}'));
  assert.ok(rules.includes('"$lt":["$usedCount","$maxUsage"]'));
  assert.deepEqual(asked.update, { $inc: { usedCount: 1 }, $addToSet: { usedBy: "u1" } });
});

test("coupon claim: giving it back takes the count off, and the customer only if this claim added them", async () => {
  const back = [];
  stub(Offer2, "updateOne", async (filter, update) => (back.push(update), {}));
  stub(Offer2, "findOneAndUpdate", async () => ({ _id: "o1", usedBy: [] }));
  await (await claimCoupon("ONCE", "u1"))();
  assert.deepEqual(back[0], { $inc: { usedCount: -1 }, $pull: { usedBy: "u1" } });
  stub(Offer2, "findOneAndUpdate", async () => ({ _id: "o1", usedBy: ["u1"] })); // a standing code they used before
  await (await claimCoupon("EVERYTIME", "u1"))();
  assert.deepEqual(back[1], { $inc: { usedCount: -1 } });
});

test("checkout claim: a waiting confirmation gets the other one's order or refund, never acts itself", async () => {
  fakeRazorpayKeys();
  const { outcomeOf } = await import("../controllers/orderControler.js");
  const states = [{ status: "PLACING" }, { status: "PLACING" }, { status: "COMPLETED", order: "ord1" }];
  stub(PendingCheckout, "findById", async () => states.shift());
  stub(Order, "findById", async (id) => ({ _id: id }));
  assert.deepEqual(await outcomeOf("pc1", { waitMs: 1 }), { _id: "ord1" });
  stub(PendingCheckout, "findById", async () => ({ status: "REFUNDED", failureReason: "Out of stock. Your payment has been refunded." }));
  await assert.rejects(outcomeOf("pc1", { waitMs: 1 }), (e) => e.status === 409 && /refunded/.test(e.message));
  stub(PendingCheckout, "findById", async () => ({ status: "PENDING" })); // the other one let go
  assert.equal(await outcomeOf("pc1", { waitMs: 1 }), null);
  stub(PendingCheckout, "findById", async () => ({ status: "PLACING" })); // still busy after the wait
  assert.equal(await outcomeOf("pc1", { tries: 3, waitMs: 1 }), null);
});
