// (14 Dec 2026) Review fixes (group fc2): the product page's cart line, checkout's coupon money off and remembered
// address owner, and the Wall's sleeve print place after a tee style change (utils/fc2Shop.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cartLineFor, checkoutSavedFor, couponOff, fitSleevesToStyle } from "../src/utils/fc2Shop.js";

test("H1: the product page finds this product's line in this size (populated product or bare id)", () => {
  const items = [
    { _id: "a", product: { _id: "p1" }, size: "S", qty: 1 },
    { _id: "b", product: { _id: "p1" }, size: "M", qty: 2 },
    { _id: "c", product: "p2", size: "M", qty: 5 },
    { _id: "d", product: null, customization: { _id: "x" }, size: "M", qty: 1 },
  ];
  assert.equal(cartLineFor(items, "p1", "M")._id, "b");
  assert.equal(cartLineFor(items, "p2", "M")._id, "c");
  assert.equal(cartLineFor(items, "p1", "L"), null);
  assert.equal(cartLineFor(null, "p1", "M"), null); // the cart couldn't be read
});

test("I4: the coupon's money off follows the subtotal (1 tee, then 3 tees)", () => {
  const coupon = { code: "IDENTEE10", percentage: 10, discountAmount: 70 };
  assert.equal(couponOff(699, coupon), 70);
  assert.equal(couponOff(2097, coupon), 210); // was stuck at 70
  assert.equal(couponOff(0, coupon), 0);
  assert.equal(couponOff(699, null), 0);
});

test("I3: checkout's remembered address + coupon come back only for the account that chose them", () => {
  const saved = { owner: "userA", shippingAddress: { city: "Chennai" }, coupon: { code: "IDENTEE10", percentage: 10 } };
  assert.equal(checkoutSavedFor(saved, "userA").shippingAddress.city, "Chennai");
  assert.deepEqual(checkoutSavedFor(saved, "userB"), {});
  assert.deepEqual(checkoutSavedFor(saved, null), {});
  assert.deepEqual(checkoutSavedFor({ shippingAddress: { city: "Old, no owner" } }, "userA"), {}); // saved before this fix
  assert.deepEqual(checkoutSavedFor(null, "userA"), {});
});

test("J3: after a tee style change a ticked sleeve gets the only place, keeps a choice, or is unticked", () => {
  const roundNeck = [
    { key: "centre-front", side: "front" },
    { key: "left-sleeve", side: "left" },
  ];
  const cleared = { front: { mockup: "f.jpg", position: "" }, left: { on: true, mockup: "l.jpg", position: "" } };
  const fitted = fitSleevesToStyle(cleared, roundNeck);
  assert.equal(fitted.left.position, "left-sleeve");
  assert.equal(fitted.left.on, true);
  assert.equal(fitted.front.position, ""); // front / back keep their own picker
  // a style with two places on the sleeve: left for the customer to choose
  const two = [...roundNeck, { key: "left-sleeve-long", side: "left" }];
  assert.equal(fitSleevesToStyle(cleared, two), cleared);
  // a style with no print place on that sleeve: unticked
  const none = fitSleevesToStyle(cleared, [{ key: "centre-front", side: "front" }]);
  assert.equal(none.left.on, false);
  // nothing to change → the very same object (no re-render loop)
  const ok = { left: { on: true, position: "left-sleeve" } };
  assert.equal(fitSleevesToStyle(ok, roundNeck), ok);
  assert.equal(fitSleevesToStyle({}, roundNeck).left, undefined);
});

test("J1: a shop / admin build stops without the server's address; the laptop and plain builds are unchanged", async () => {
  const { default: config } = await import("../vite.config.js");
  const keep = { api: process.env.VITE_API_URL, allow: process.env.VITE_ALLOW_LOCAL_API };
  try {
    delete process.env.VITE_ALLOW_LOCAL_API;
    delete process.env.VITE_API_URL;
    assert.throws(() => config({ command: "build", mode: "shop" }), /VITE_API_URL is not set/);
    assert.throws(() => config({ command: "build", mode: "admin" }), /VITE_API_URL is not set/);
    assert.ok(config({ command: "serve", mode: "shop" })); // npm run dev:shop
    assert.ok(config({ command: "serve", mode: "development" })); // npm run dev
    assert.ok(config({ command: "build", mode: "production" })); // npm run build (both together, the laptop)
    process.env.VITE_API_URL = "http://localhost:5000";
    assert.throws(() => config({ command: "build", mode: "shop" }), /an address on this laptop/);
    process.env.VITE_ALLOW_LOCAL_API = "1"; // a build meant for this laptop, said on purpose
    assert.ok(config({ command: "build", mode: "shop" }));
    delete process.env.VITE_ALLOW_LOCAL_API;
    process.env.VITE_API_URL = "https://backend.identee.co.in";
    assert.ok(config({ command: "build", mode: "shop" }));
  } finally {
    for (const [k, v] of [["VITE_API_URL", keep.api], ["VITE_ALLOW_LOCAL_API", keep.allow]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
