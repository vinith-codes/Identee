// (14 Dec 2026) Review LOW fixes (group fc2b): colour picker start colour, star rows, footer social links, "use my
// location" with no delivery states, the kept "Payment received" note, and the art slices' failed loads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hexToRgb, starCount, socialUrl, locationState, paidPendingFor, paidPendingRecord } from "../src/utils/fc2bLow.js";

test("I1: hexToRgb reads short and long hex; anything else is black (and is no longer sent back on open)", () => {
  assert.deepEqual(hexToRgb("#fff"), { r: 255, g: 255, b: 255 });
  assert.deepEqual(hexToRgb("#C93FB0"), { r: 0xc9, g: 0x3f, b: 0xb0 });
  assert.deepEqual(hexToRgb("__premium_gold"), { r: 0, g: 0, b: 0 });
  assert.deepEqual(hexToRgb("#12345z"), { r: 0, g: 0, b: 0 });
  assert.deepEqual(hexToRgb(undefined), { r: 0, g: 0, b: 0 });
});

test("I12: star rows stay 0-5 and never throw", () => {
  assert.equal(starCount(4.4), 4);
  assert.equal(starCount(4.6), 5);
  assert.equal(starCount(7), 5);
  assert.equal(starCount(-2), 0);
  assert.equal(starCount(undefined), 0);
  assert.equal(starCount("3"), 3);
  for (const v of [7, -2, NaN, null]) {
    assert.doesNotThrow(() => "★".repeat(starCount(v)) + "★".repeat(5 - starCount(v)));
  }
});

test("I13: footer social links accept the real site (and its sub-sites) but not look-alikes", () => {
  assert.equal(socialUrl("instagram.com/identee", "instagram.com"), "https://instagram.com/identee");
  assert.equal(socialUrl("https://www.instagram.com/identee", "instagram.com"), "https://www.instagram.com/identee");
  assert.equal(socialUrl("https://m.facebook.com/identee", "facebook.com"), "https://m.facebook.com/identee");
  assert.equal(socialUrl("https://evilinstagram.com/x", "instagram.com"), null);
  assert.equal(socialUrl("identee.co.in", "instagram.com"), null);
  assert.equal(socialUrl("", "youtube.com"), null);
  assert.equal(socialUrl("javascript:alert(1)", "youtube.com"), null);
});

test("I11: 'Use my current location' with no delivery states keeps the state and doesn't say 'we don't deliver'", () => {
  assert.deepEqual(locationState("Tamil Nadu", []), { state: "Tamil Nadu", notServed: false });
  assert.deepEqual(locationState("Tamil Nadu", undefined), { state: "Tamil Nadu", notServed: false });
  assert.deepEqual(locationState("tamil nadu", ["Tamil Nadu", "Kerala"]), { state: "Tamil Nadu", notServed: false });
  assert.deepEqual(locationState("Goa", ["Tamil Nadu"]), { state: "", notServed: true });
  assert.deepEqual(locationState("", ["Tamil Nadu"]), { state: "", notServed: false });
});

test("I15: the kept 'Payment received' comes back after a reload, only for the same account and for a few hours", () => {
  const pay = { razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: "sig" };
  const now = 1_000_000_000_000;
  const saved = JSON.parse(JSON.stringify(paidPendingRecord("userA", pay, now)));
  assert.deepEqual(paidPendingFor(saved, "userA", now + 60_000), pay);
  assert.equal(paidPendingFor(saved, "userB", now + 60_000), null);
  assert.equal(paidPendingFor(saved, null, now), null);
  assert.equal(paidPendingFor(saved, "userA", now + 7 * 3600 * 1000), null); // old
  assert.equal(paidPendingFor(null, "userA", now), null);
  assert.equal(paidPendingFor({ owner: "userA", at: now, payment: {} }, "userA", now), null);
});
