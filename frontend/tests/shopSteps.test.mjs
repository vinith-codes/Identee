// The shopping steps told to Google Analytics (25 Dec 2026): the right sums, and never a customer's own words.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let sent = [];
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = { gtag: (...a) => sent.push(a) };
const steps = await import("../src/utils/shopSteps.js");
const page = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
beforeEach(() => {
  sent = [];
  store.clear();
  globalThis.window.gtag = (...a) => sent.push(a);
});
const said = () => JSON.stringify(sent);
const PRIVATE = ["Karthik", "karthik@example.com", "9876543210", "12 Gandhi Street"];
const noPrivate = () => PRIVATE.forEach((p) => assert.ok(!said().includes(p), `${p} was sent`));

test("a shop tee viewed: its own name, collection and price", () => {
  steps.teeViewed(steps.readyTee({ _id: "r1", name: "GTA · Night Drive" }, "gta"), 699);
  assert.deepEqual(sent, [["event", "view_item", { currency: "INR", value: 699, items: [{ item_id: "r1", item_name: "GTA · Night Drive", item_category: "Shop your IDENTEE", item_category2: "gta", price: 699, quantity: 1 }] }]]);
});
test("a Wall tee's title is never sent", () => {
  steps.teeViewed(steps.wallTee({ id: "w1", title: "Karthik's birthday" }), 799);
  assert.equal(sent[0][2].items[0].item_name, "Wall tee");
  noPrivate();
});
test("a custom design goes by its kind of tee, never its name", () => {
  const d = { _id: "d1", name: "Karthik 7", garmentType: "oversized-tshirt", players: [{ name: "Karthik" }] };
  steps.designAddedToCart(d._id, steps.designTee(d), [{ size: "L", qty: 2 }], [{ customization: d, size: "L", qty: 5, price: 3995 }]);
  assert.deepEqual(sent[0][2], { currency: "INR", value: 1598, items: [{ item_id: "custom-oversized-tshirt", item_name: "Custom oversized tee", item_category: "Design Room", item_variant: "L", price: 799, quantity: 2 }] });
  noPrivate();
});
test("a team order added: every tee of it, at the cart's price", () => {
  const cart = [{ customization: { _id: "t1" }, size: "M", qty: 2, price: 1398 }, { customization: { _id: "t1" }, size: "XL", qty: 1, price: 699 }, { customization: { _id: "other" }, size: "M", qty: 9, price: 1 }];
  steps.designAddedToCart("t1", steps.customTee("oversized-tshirt"), [], cart);
  assert.equal(sent[0][2].value, 2097);
  assert.equal(sent[0][2].items.length, 2);
});
test("checkout, then the order: the same tee by the same name, also when the customer renamed their copy", () => {
  const copy = { _id: "c1", name: "Karthik's tee", fromReady: "r1", garmentType: "oversized-tshirt" };
  steps.noteTee("c1", steps.readyTee({ _id: "r1", name: "GTA · Night Drive" }));
  steps.checkoutStarted([{ _id: "l1", customization: copy, size: "M", qty: 1, price: 699 }]);
  steps.orderPlaced({
    _id: "o1", totalPrice: 699, shippingPrice: 0,
    orderItems: [{ name: "Karthik's tee — Oversized Tee", customization: "c1", size: "M", qty: 1, price: 699 }],
    shippingAddress: { firstName: "Karthik", email: "karthik@example.com", phoneNumber: 9876543210, street: "12 Gandhi Street" },
  });
  assert.deepEqual(sent.map((e) => e[1]), ["begin_checkout", "purchase"]);
  for (const e of sent) assert.equal(e[2].items[0].item_name, "GTA · Night Drive");
  noPrivate();
});
test("a renamed copy with nothing noted (another phone) goes by a general name", () => {
  steps.checkoutStarted([{ customization: { _id: "c9", name: "Karthik", fromReady: "r1" }, size: "M", qty: 1, price: 699 }]);
  steps.orderPlaced({ _id: "o2", totalPrice: 699, orderItems: [{ name: "Karthik", customization: "zz", size: "M", qty: 1, price: 699 }] });
  assert.equal(sent[0][2].items[0].item_name, "Shop your IDENTEE tee");
  assert.equal(sent[1][2].items[0].item_name, "Custom tee");
  noPrivate();
});
test("an order with a coupon and delivery: value = paid for the tees, delivery apart", () => {
  // 2 × 799 = 1598, 10% off = 160 (whole rupees), delivery 100
  steps.orderPlaced({ _id: "o3", totalPrice: 1538, shippingPrice: 100, coupon: { code: "IDENTEE10" }, orderItems: [{ name: "x", customization: "d1", size: "L", qty: 2, price: 1598 }] });
  const b = sent[0][2];
  assert.equal(b.transaction_id, "o3");
  assert.equal(b.value, 1438);
  assert.equal(b.shipping, 100);
  assert.equal(b.coupon, "IDENTEE10");
  assert.deepEqual([b.items[0].price, b.items[0].discount, b.items[0].quantity], [719, 80, 2]);
});
test("nothing for a test order, in test mode, or without the tag; a broken tag never throws", () => {
  const order = { _id: "o4", totalPrice: 1, orderItems: [] };
  steps.orderPlaced({ ...order, isTest: true });
  localStorage.setItem("userInfo", JSON.stringify({ testMode: true }));
  steps.orderPlaced(order);
  steps.designStarted("polo");
  assert.equal(sent.length, 0);
  localStorage.removeItem("userInfo");
  delete globalThis.window.gtag;
  steps.orderPlaced(order);
  globalThis.window.gtag = () => { throw new Error("blocked"); };
  steps.orderPlaced(order);
  steps.orderPlaced(undefined);
});
test("each step is told from its page, and the order from one place only", () => {
  assert.match(page("pages/ReadyDesignPage.jsx"), /teeViewed\(readyTee/);
  assert.match(page("studio/DesignRoomPage.jsx"), /!startTold\.current/);
  assert.match(page("components/checkout/CheckoutFlow.jsx"), /useRef\(step > 1\)/);
  assert.equal(page("components/checkout/PaymentStep.jsx").split("orderPlaced(order)").length, 2);
  assert.match(page("pages/PolicyPage.jsx"), /Google Analytics is also told the steps to an order/);
});
test("Buy now with a full tab history: a window of the page being left gets no step on the new page", () => {
  const src = page("utils/backClose.js");
  assert.match(src, /setLeaving\(true\)/);
  assert.match(src, /open\.filter\(\(w\) => !w\.leaving\)\.length/);
});
