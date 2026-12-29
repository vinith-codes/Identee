// (30 Dec 2026) what the full test of the website found
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cartDelivery, isShopTee } from "../src/utils/policyRules.js";
import { whatsappLink } from "../src/utils/mobileNumber.js";

const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const rule = { rate: 100, freeFrom: 3 };
const shop = (qty) => ({ qty, customization: { _id: "a", fromReady: "r1" } }); // a finished tee, as the cart gets it
const own = (qty) => ({ qty, customization: { _id: "b" } });

test("the cart of a new customer: shop tees ship free, own designs pay until 3 pieces — the server's own rule", () => {
  assert.equal(cartDelivery([shop(1)], rule), "Free");
  assert.equal(cartDelivery([shop(1), { qty: 1, product: { _id: "p" } }], rule), "Free");
  assert.equal(cartDelivery([shop(1)], null), "Free");
  assert.equal(cartDelivery([own(1)], rule), "₹100, added at checkout");
  assert.equal(cartDelivery([own(1), shop(1)], rule), "₹100, added at checkout");
  assert.equal(cartDelivery([own(1), shop(2)], rule), "Free");
  assert.equal(cartDelivery([own(1)], null), "Added at checkout");
  assert.equal(isShopTee({ customization: "an id only" }), false);
  const server = fs.readFileSync(new URL("../../server/services/checkoutService.js", import.meta.url), "utf8");
  assert.match(server, /shopTee: Boolean\(customization\.fromReady\)/);
  assert.match(server, /lines\.every\(\(l\) => l\.shopTee\) \? 0 : usual/);
  assert.match(fs.readFileSync(new URL("../../server/controllers/userControler.js", import.meta.url), "utf8"), /populate\("cartItems\.customization", "[^"]*\bfromReady\b/);
});

test("'Chat with us' goes somewhere: WhatsApp, else the Contact page", () => {
  const nav = read("components/Navbar.jsx");
  assert.doesNotMatch(nav, /to="\/chat"/);
  assert.match(nav, /<ChatLink\s+number=/);
  assert.equal(whatsappLink("8870008311"), "https://wa.me/918870008311");
  assert.equal(whatsappLink(undefined), "");
});

test("what was asked for before the login is finished after it: once, on the same tee, soon, and only real sizes", async () => {
  const { keepForLogin, takeAfterLogin } = await import("../src/utils/afterLogin.js");
  const box = {};
  const real = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const put = (o) => Object.defineProperty(globalThis, "sessionStorage", { value: o, configurable: true });
  put({ getItem: (k) => box[k] ?? null, setItem: (k, v) => (box[k] = v), removeItem: (k) => delete box[k] });
  try {
    const want = { slug: "tiger", colour: "black", why: "cart", items: [{ size: "M", qty: 1 }, { size: "L", qty: 2 }] };
    keepForLogin(want);
    assert.deepEqual(takeAfterLogin("tiger"), { why: "cart", colour: "black", items: want.items });
    assert.equal(takeAfterLogin("tiger"), null, "once");
    keepForLogin(want);
    assert.equal(takeAfterLogin("other"), null, "not on another tee");
    keepForLogin(want, Date.now() - 31 * 60_000);
    assert.equal(takeAfterLogin("tiger"), null, "not half an hour later");
    for (const items of [[], null, [{ size: "M", qty: 0 }], [{ size: "M", qty: 1.5 }], [{ size: 3, qty: 1 }], [{ size: "M", qty: 500 }]]) {
      keepForLogin({ ...want, items });
      assert.equal(takeAfterLogin("tiger"), null);
    }
    keepForLogin({ ...want, why: "delete" });
    assert.equal(takeAfterLogin("tiger"), null);
    box["identee-after-login"] = "{broken";
    assert.equal(takeAfterLogin("tiger"), null);
    put({ getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() {} });
    keepForLogin(want);
    assert.equal(takeAfterLogin("tiger"), null);
  } finally {
    real ? Object.defineProperty(globalThis, "sessionStorage", real) : delete globalThis.sessionStorage;
  }
});
