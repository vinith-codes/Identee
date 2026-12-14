// Low review fixes for the shop pages (14 Dec 2026): the helpers in src/utils/fc2aPageHelpers.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNextPath, shownUnitPrice, designToUpdate, orderPaymentSummary } from "../src/utils/fc2aPageHelpers.js";

test("login next=: only a page of this site — '/\\host' (read by browsers as //host) is refused", () => {
  assert.equal(safeNextPath("/orders"), "/orders");
  assert.equal(safeNextPath("/customize/oversized?design=abc"), "/customize/oversized?design=abc");
  assert.equal(safeNextPath("//evil.com"), "");
  assert.equal(safeNextPath("/\\evil.com"), "");
  assert.equal(safeNextPath("/orders\\..\\x"), "");
  assert.equal(safeNextPath("https://evil.com"), "");
  assert.equal(safeNextPath("/login?next=/x"), "");
  assert.equal(safeNextPath(""), "");
  assert.equal(safeNextPath(null), "");
});

test("buy now: the piece price is the member price when the server gave a lower one, as on the product page", () => {
  assert.equal(shownUnitPrice({ price: 699, subscriptionPrice: 629 }), 629);
  assert.equal(shownUnitPrice({ price: 699, subscriptionPrice: 699 }), 699); // not a member: the server sends the same price
  assert.equal(shownUnitPrice({ price: 699 }), 699);
  assert.equal(shownUnitPrice({ price: 499, subscriptionPrice: 0 }), 499);
});

test("flat studio: Order/Save again updates the design this tab saved for the same garment", () => {
  assert.equal(designToUpdate({ id: "d1", type: "oversized" }, "oversized"), "d1");
  assert.equal(designToUpdate({ id: "d1", type: "oversized" }, "round-neck"), null);
  assert.equal(designToUpdate(null, "oversized"), null);
});

test("order page: a GST-inclusive order's rows add up to the grand total", () => {
  // one Oversized tee ₹699 + ₹100 shipping, same state
  const s = orderPaymentSummary({ gstIncluded: true, cgstPrice: 16.64, sgstPrice: 16.64, shippingPrice: 100, totalPrice: 799, paymentMethod: "RAZORPAY", isPaid: true });
  assert.equal(s.items, 699);
  assert.equal(s.taxIncluded, true);
  assert.equal(s.items + 100, 799);
  assert.deepEqual(s.payment, { label: "Paid", tone: "gold" });

  // with IDENTEE10 on 3 tees (free shipping): items shown before the discount
  const c = orderPaymentSummary({ gstIncluded: true, igstPrice: 89.86, shippingPrice: 0, totalPrice: 1887, coupon: { code: "IDENTEE10", discountAmount: 210 } });
  assert.equal(c.items, 2097);
  assert.equal(c.items - 210 + 0, 1887);

  // an older order (GST added on top)
  const o = orderPaymentSummary({ gstIncluded: false, cgstPrice: 25, sgstPrice: 25, shippingPrice: 100, totalPrice: 1150 });
  assert.equal(o.items, 1000);
  assert.equal(o.items + 25 + 25 + 100, 1150);
});

test("order page: cash on delivery is not a red 'Payment pending'", () => {
  assert.deepEqual(orderPaymentSummary({ paymentMethod: "COD", isPaid: false }).payment, { label: "Cash on delivery", tone: "neutral" });
  assert.deepEqual(orderPaymentSummary({ paymentMethod: "COD", isPaid: true }).payment, { label: "Paid", tone: "gold" });
  assert.deepEqual(orderPaymentSummary({ paymentMethod: "RAZORPAY", isPaid: false }).payment, { label: "Payment pending", tone: "danger" });
});
