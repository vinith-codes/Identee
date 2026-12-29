// (25 Dec 2026) the customer's mobile number: what the boxes accept, and what the team sees.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { customerPhone, isMobile, mobileForBox, showMobile, typedMobile, whatsappLink } from "../src/utils/mobileNumber.js";
import { cleanContactPhone } from "../../server/utils/contactPhone.js";

const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("typing, pasting and autofill all end in the ten digits", () => {
  for (const v of ["9876543210", "98765 43210", "+91 98765-43210", "+919876543210", "919876543210", "09876543210", "+91 098765 43210".replace(" 0", " ")]) assert.equal(typedMobile(v), "9876543210", v);
  // typed one key at a time, with the 91 in front
  let box = "";
  for (const k of "919876543210") box = typedMobile(box + k);
  assert.equal(box, "9876543210");
  // a number that itself starts with 91 is left alone
  box = "";
  for (const k of "9198765432") box = typedMobile(box + k);
  assert.equal(box, "9198765432");
  assert.equal(typedMobile("+91 9198765432"), "9198765432");
  assert.equal(typedMobile(undefined), "");
});

test("only a real Indian mobile passes, and the server agrees with the page", () => {
  for (const v of ["9876543210", "6000000000", "5876543210", "98765", "98765432101", "", "9198765432"]) assert.equal(isMobile(v), Boolean(cleanContactPhone(v)), v);
});

test("the team sees the number given, else the login number, else the one on the address", () => {
  const addresses = [{ phoneNumber: 9000000001 }, { phoneNumber: 9000000002, isDefault: true }];
  assert.deepEqual(customerPhone({ contactPhone: "+919876543210", addresses }), { number: "9876543210", from: "account" });
  assert.deepEqual(customerPhone({ addresses }), { number: "9000000002", from: "address" });
  assert.deepEqual(customerPhone({ addresses: [{ phoneNumber: null }] }), { number: "", from: "" });
  assert.deepEqual(customerPhone(null), { number: "", from: "" });
  assert.equal(showMobile("+919876543210"), "+91 98765 43210");
  assert.equal(whatsappLink("+919876543210"), "https://wa.me/919876543210");
  assert.equal(whatsappLink("12"), "");
  assert.equal(mobileForBox("+9112"), "");
});

test("the offers tick starts empty, and the number is not kept in the browser with the login", () => {
  assert.match(read("pages/LoginPage.jsx"), /\[offers, setOffers\] = useState\(false\)/);
  assert.match(read("services/authService.js"), /const \{ askPhone, confirmPhone, suggestPhone, \.\.\.user \} = data/);
});

test("the privacy page says the number is asked for and that offers need the tick", () => {
  const page = read("pages/PolicyPage.jsx");
  assert.match(page, /We ask for the mobile number when you sign up/);
  assert.match(page, /offers on WhatsApp only if you ticked/);
  assert.doesNotMatch(page, /we do not send marketing messages/);
});

test("Google and Meta are never handed the number", () => {
  assert.doesNotMatch(read("utils/shopSteps.js"), /contactPhone|mobile/i);
  const config = read("../vite.config.js");
  const off = config.indexOf("fbq('set', 'autoConfig', false, '${META_PIXEL_ID}')");
  assert.ok(off > 0 && off < config.indexOf("fbq('init', '${META_PIXEL_ID}')"), "Meta's own reading of the page is off before it starts");
});
