// (25 Dec 2026) the mobile number asked at sign-up: kept apart from the login, never required of an older page,
// asked once of older customers, never of the team.
import { test, afterEach, before } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import User from "../models/userModel.js";
import OtpChallenge from "../models/otpChallengeModel.js";
import { completeOtpSignup, getUserProfile, saveContactPhone, updateUserProfile, verifyLoginOtp } from "../controllers/userControler.js";
import { cleanContactPhone, setOffers, shouldAskPhone, suggestedPhone } from "../utils/contactPhone.js";
import { hashOtp } from "../utils/otp.js";

const saved = [];
const stub = (obj, name, fn) => {
  saved.push([obj, name, obj[name]]);
  obj[name] = fn;
};
before(() => (process.env.JWT_SECRET ||= "test-only"));
afterEach(() => {
  while (saved.length) {
    const [obj, name, fn] = saved.pop();
    obj[name] = fn;
  }
});
const ID = "6ae0e519fd34553aecf59db3";
const run = async (handler, req) => {
  const res = { statusCode: 200, body: null, locals: {} };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  let error = null;
  await handler({ headers: {}, ...req }, res, (e) => (error = e));
  return { status: res.statusCode, body: res.body, error: error?.message || "" };
};
const doc = (fields = {}) => {
  const u = new User({ name: "Test", email: "a@example.com", ...fields });
  u.saves = 0;
  u.save = async () => ((u.saves += 1), u);
  return u;
};
const token = (identifier = "new@example.com") => jwt.sign({ purpose: "signup", identifier, channel: "email" }, process.env.JWT_SECRET);

test("the number: every usual way of writing it, and nothing else", () => {
  for (const ok of ["9876543210", "98765 43210", "+91 98765-43210", "919876543210", "09876543210", 9876543210]) assert.equal(cleanContactPhone(ok), "+919876543210", String(ok));
  for (const bad of ["", "12345", "1234567890", "98765432101", "abc", "a@b.co", null, undefined, {}, ["9876543210"], { $gt: "" }]) assert.equal(cleanContactPhone(bad), "", String(bad));
});

test("sign-up saves the number apart from the login phone, with the offers tick and its day", async () => {
  let made = null;
  stub(User, "findOne", async () => null);
  stub(User, "create", async (f) => ((made = f), new User(f)));
  const r = await run(completeOtpSignup, { body: { signupToken: token(), name: "Asha", contactPhone: "98765 43210", whatsappOffers: true } });
  assert.equal(r.status, 201);
  assert.equal(made.contactPhone, "+919876543210");
  assert.equal(made.phone, undefined, "never a login name");
  assert.equal(made.whatsappOffers, true);
  assert.ok(made.whatsappOffersAt instanceof Date);
  assert.equal(JSON.stringify(r.body).includes("98765"), false, "the number isn't sent back into the browser's storage");
});

test("sign-up: a wrong number is refused before any account is made; not ticked = no offers", async () => {
  let made = null;
  stub(User, "findOne", async () => null);
  stub(User, "create", async (f) => ((made = f), new User(f)));
  for (const contactPhone of ["12345", "", null]) {
    const r = await run(completeOtpSignup, { body: { signupToken: token(), name: "Asha", contactPhone } });
    assert.equal(r.status, 400);
    assert.match(r.error, /10-digit mobile/);
  }
  assert.equal(made, null);
  await run(completeOtpSignup, { body: { signupToken: token(), name: "Asha", contactPhone: "9876543210", whatsappOffers: false } });
  assert.equal(made.whatsappOffers, false);
  assert.equal(made.whatsappOffersAt, undefined);
});

test("a page opened before this release (no number sent) can still sign up", async () => {
  let made = null;
  stub(User, "findOne", async () => null);
  stub(User, "create", async (f) => ((made = f), new User(f)));
  const r = await run(completeOtpSignup, { body: { signupToken: token(), name: "Asha" } });
  assert.equal(r.status, 201);
  assert.equal("contactPhone" in made, false);
});

test("who is asked at login: customers without a number, once; never the team", () => {
  assert.equal(shouldAskPhone({}), true);
  for (const u of [{ isAdmin: true }, { isSeller: true }, { isDelivery: true }, { phone: "+919876543210" }, { contactPhone: "+919876543210" }, { contactPhoneAskedAt: new Date() }]) assert.equal(shouldAskPhone(u), false, JSON.stringify(u));
});

test("login: an older customer is asked, with the number on their address offered", async () => {
  const code = "123456";
  const login = async (u) => {
    stub(OtpChallenge, "findOne", async () => ({ codeHash: hashOtp("a@example.com", code), expiresAt: new Date(Date.now() + 60000), attempts: 0, save: async () => {} }));
    stub(User, "findOne", async () => u);
    return (await run(verifyLoginOtp, { body: { identifier: "a@example.com", otp: code } })).body;
  };
  const a = await login(doc({ addresses: [{ doorNo: "1", phoneNumber: 9000000001 }, { doorNo: "2", phoneNumber: 9000000002, isDefault: true }] }));
  assert.equal(a.askPhone, true);
  assert.equal(a.suggestPhone, "9000000002");
  assert.ok(a.token);
  const b = await login(doc({ contactPhone: "+919876543210" }));
  assert.equal("askPhone" in b, false);
  const c = await login(doc({ isAdmin: true }));
  assert.equal("askPhone" in c, false);
  assert.equal(suggestedPhone({ addresses: [{ phoneNumber: 12 }] }), "");
  assert.equal(suggestedPhone({}), "");
});

test("the login page's answer: a number is saved, Later is remembered, rubbish is refused", async () => {
  const u = doc();
  stub(User, "findById", async () => u);
  const req = (body) => run(saveContactPhone, { user: { _id: ID }, body });
  assert.equal((await req({ contactPhone: "123" })).status, 400);
  assert.equal((await req({})).status, 400);
  assert.equal(u.saves, 0);
  assert.deepEqual((await req({ later: true })).body, { ok: true });
  assert.ok(u.contactPhoneAskedAt);
  assert.equal(u.contactPhone, undefined);
  await req({ contactPhone: "+91 9876543210", whatsappOffers: true });
  assert.equal(u.contactPhone, "+919876543210");
  assert.equal(u.whatsappOffers, true);
  assert.equal(u.phone, undefined);
});

test("Account: change it, take it off (offers go too), and a save that doesn't mention it changes nothing", async () => {
  const u = doc({ contactPhone: "+919876543210", whatsappOffers: true, whatsappOffersAt: new Date() });
  stub(User, "findById", async () => u);
  const put = (body) => run(updateUserProfile, { user: { _id: ID }, body });
  await put({ name: "New name" });
  assert.equal(u.contactPhone, "+919876543210");
  assert.equal(u.whatsappOffers, true);
  const bad = await put({ contactPhone: "12" });
  assert.equal(bad.status, 400);
  assert.equal(u.contactPhone, "+919876543210");
  await put({ contactPhone: "9123456789", whatsappOffers: "true" });
  assert.equal(u.contactPhone, "+919123456789");
  await put({ contactPhone: "", whatsappOffers: "true" });
  assert.equal(u.contactPhone, undefined);
  assert.equal(u.whatsappOffers, false);
  assert.equal(u.whatsappOffersAt, undefined);
  assert.equal(shouldAskPhone(u), false, "not asked again after taking it off");
});

test("the offers day is kept when the tick is saved again, and the profile page gets both", async () => {
  const day = new Date("2026-12-25");
  const u = doc({ contactPhone: "+919876543210", whatsappOffers: true, whatsappOffersAt: day });
  setOffers(u, "true");
  assert.equal(+u.whatsappOffersAt, +day);
  stub(User, "findById", () => ({ populate: () => ({ select: async () => u }) }));
  const r = await run(getUserProfile, { user: { _id: ID } });
  assert.equal(r.body.contactPhone, "+919876543210");
  assert.equal(r.body.whatsappOffers, true);
});
