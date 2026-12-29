// (29 Dec 2026) the login page: mobile number first, then Google and the email code, as the backend has them switched on
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cleanOptions, EMAIL_ONLY, insideAnApp, keepOptions, keptOptions } from "../src/utils/loginOptions.js";

const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const real = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const store = (o) => Object.defineProperty(globalThis, "localStorage", { value: o, configurable: true });
afterEach(() => (real ? Object.defineProperty(globalThis, "localStorage", real) : delete globalThis.localStorage));

test("whatever the backend answers, the email code is always there", () => {
  for (const bad of [null, undefined, "", "<html>", {}, { email: false }, { phone: "true", google: 5 }, { google: "javascript:alert(1)" }]) assert.deepEqual(cleanOptions(bad), EMAIL_ONLY, String(bad));
  const google = "123-abc.apps.googleusercontent.com";
  assert.deepEqual(cleanOptions({ phone: true, google }), { email: true, phone: true, google });
});

test("the last answer is kept for a quick start; blocked or broken storage is no problem", () => {
  const box = {};
  store({ getItem: (k) => box[k] ?? null, setItem: (k, v) => (box[k] = v) });
  assert.equal(keptOptions(), null);
  keepOptions({ email: true, phone: true, google: "" });
  assert.equal(keptOptions().phone, true);
  box["identee-login-options"] = "{broken";
  assert.equal(keptOptions(), null);
  const no = () => {
    throw new Error("blocked");
  };
  store({ getItem: no, setItem: no });
  assert.equal(keptOptions(), null);
  keepOptions(EMAIL_ONLY);
});

test("Google isn't offered inside Instagram's or Facebook's own browser, where it refuses to work", () => {
  assert.equal(insideAnApp("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36 Instagram 350.0"), true);
  assert.equal(insideAnApp("Mozilla/5.0 (iPhone) AppleWebKit/605 Mobile/15E148 [FBAN/FBIOS;FBAV/480]"), true);
  assert.equal(insideAnApp("Mozilla/5.0 (Linux; Android 14; Pixel; wv) Chrome/130 Mobile"), true);
  assert.equal(insideAnApp("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36"), false);
  assert.equal(insideAnApp("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1) AppleWebKit/605.1 Version/18.1 Mobile/15E148 Safari/604.1"), false);
});

test("the admin website stays with email, and MSG91's website script (it carries another company's tracker) is never used", () => {
  assert.match(read("pages/LoginPage.jsx"), /APP === "admin" \? EMAIL_ONLY : keptOptions\(\)/);
  for (const f of ["pages/LoginPage.jsx", "utils/loginOptions.js", "components/GoogleButton.jsx", "services/authService.js"]) assert.doesNotMatch(read(f), /verify\.msg91|phone91|otp-provider/);
});

test("the policies name the new logins", () => {
  const page = read("pages/PolicyPage.jsx");
  assert.match(page, /code sent to your mobile number or your email, or with Google/);
  assert.match(page, /MSG91<\/strong> — our SMS provider/);
  assert.match(page, /never your password/);
});
