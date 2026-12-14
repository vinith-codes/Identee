// Signing out of the shop (utils/signOut.js, 14 Dec 2026): the login, the Design Room's work and checkout's remembered
// address and coupon all go, and the page loads afresh — so the app's memory can't keep the previous customer.
import { test } from "node:test";
import assert from "node:assert/strict";

const store = () => {
  const box = new Map();
  return {
    box,
    getItem: (k) => (box.has(k) ? box.get(k) : null),
    setItem: (k, v) => box.set(k, String(v)),
    removeItem: (k) => box.delete(k),
    key: (i) => [...box.keys()][i] ?? null,
    get length() {
      return box.size;
    },
  };
};
globalThis.localStorage = store();
globalThis.sessionStorage = store();
const went = [];
globalThis.window = { location: { assign: (to) => went.push(to) } };

const { signOutOfShop, CHECKOUT_KEY } = await import("../src/utils/signOut.js");

test("sign out: login, checkout's address + coupon and the design room are forgotten, then the page loads afresh", () => {
  localStorage.setItem("userInfo", JSON.stringify({ _id: "u1", token: "t" }));
  localStorage.setItem("identee:keep-me", "a setting that isn't about the customer");
  sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify({ shippingAddress: { name: "Previous customer" }, coupon: { code: "IDENTEE10" } }));
  signOutOfShop("/");
  assert.equal(localStorage.getItem("userInfo"), null);
  assert.equal(sessionStorage.getItem(CHECKOUT_KEY), null);
  assert.equal(localStorage.getItem("identee:keep-me"), "a setting that isn't about the customer");
  assert.deepEqual(went, ["/"]); // a full page load, not an in-app move (that kept the old login in memory)
});

test("sign out still goes through when the browser blocks storage", () => {
  const was = globalThis.sessionStorage;
  globalThis.sessionStorage = {
    removeItem: () => {
      throw new Error("blocked");
    },
  };
  went.length = 0;
  signOutOfShop("/");
  assert.deepEqual(went, ["/"]);
  globalThis.sessionStorage = was;
});
