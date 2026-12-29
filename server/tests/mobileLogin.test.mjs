// (29 Dec 2026) mobile number first, then Google and the email code: who gets in, who doesn't, and what each SMS costs.
// A small stand-in for the database, and stand-ins for MSG91 and Google: no SMS, no network.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import axios from "axios";
import jwt from "jsonwebtoken";
import User from "../models/userModel.js";
import OtpChallenge from "../models/otpChallengeModel.js";
import SmsCounter from "../models/smsCounterModel.js";
import { addTeamMember, completeOtpSignup, googleLogin, linkLogin, loginOptions, requestLoginOtp, updateUser, verifyLoginOtp } from "../controllers/userControler.js";
import { siteGuide } from "../data/siteKnowledge.js";
import { hashOtp } from "../utils/otp.js";
import { forgetGoogleKeys } from "../utils/googleToken.js";
import { claimSms, indiaDay, PER_NUMBER_A_DAY } from "../utils/smsCaps.js";
import { shouldConfirmPhone } from "../utils/loginRules.js";

const PHONE = "+919876543210";
const ENV = ["PHONE_LOGIN_ENABLED", "SMS_PROVIDER", "MSG91_WIDGET_ID", "MSG91_WIDGET_TOKEN", "SMS_DAILY_MAX", "GOOGLE_CLIENT_ID", "JWT_SECRET"];
let users, challenge, counters, calls, msg91, saved, envWas;
const stub = (o, n, f) => (saved.push([o, n, o[n]]), (o[n] = f));

const person = (f = {}) => {
  const u = new User({ name: "Asha", ...f });
  u.save = async () => u;
  users.push(u);
  return u;
};
const matches = (u, q) => Object.entries(q).every(([k, v]) => (k === "_id" && v?.$ne ? String(u._id) !== String(v.$ne) : String(u[k] ?? "") === String(v)));

beforeEach(() => {
  envWas = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { JWT_SECRET: "test-only", PHONE_LOGIN_ENABLED: "true", SMS_PROVIDER: "msg91widget", MSG91_WIDGET_ID: "w1", MSG91_WIDGET_TOKEN: "t1", GOOGLE_CLIENT_ID: "shop.apps.googleusercontent.com" });
  delete process.env.SMS_DAILY_MAX;
  users = [];
  counters = new Map();
  calls = [];
  saved = [];
  challenge = null;
  msg91 = { send: { type: "success", message: "req-1" }, verify: { type: "success", message: "ticket" } };
  stub(User, "findOne", async (q) => users.find((u) => matches(u, q)) || null);
  stub(User, "findById", async (id) => users.find((u) => String(u._id) === String(id)) || null);
  stub(User, "exists", async (q) => (users.some((u) => matches(u, q)) ? { _id: 1 } : null));
  stub(User, "countDocuments", async () => 5);
  stub(User, "create", async (f) => {
    if (users.some((u) => (f.email && u.email === f.email) || (f.phone && u.phone === f.phone))) throw Object.assign(new Error("dup"), { code: 11000 });
    return person(f);
  });
  // one login code at a time is enough here (scOtpClaim has its own tests)
  stub(OtpChallenge, "updateOne", async (q, u) => {
    if (u.$setOnInsert && !challenge) challenge = { ...u.$setOnInsert, attempts: 0, lastSentAt: null };
    if (u.$set && !q.windowStart) Object.assign(challenge, u.$set);
    if (u.$inc) for (const [k, v] of Object.entries(u.$inc)) challenge[k] += v;
    for (const k of Object.keys(u.$unset || {})) delete challenge[k];
  });
  stub(OtpChallenge, "findOne", async () => (challenge ? { ...challenge, save: async function () { Object.assign(challenge, { attempts: this.attempts, codeHash: this.codeHash, expiresAt: this.expiresAt }); } } : null));
  stub(OtpChallenge, "findOneAndUpdate", async (q, u) => {
    if (q.requestId !== undefined && q.requestId !== challenge.requestId) return null;
    if (q.attempts?.$lt !== undefined && !(challenge.attempts < q.attempts.$lt)) return null;
    const before = { ...challenge };
    for (const [k, v] of Object.entries(u.$inc || {})) challenge[k] = (challenge[k] || 0) + v;
    Object.assign(challenge, u.$set);
    for (const k of Object.keys(u.$unset || {})) delete challenge[k];
    return u.$inc?.attempts ? { ...challenge } : before;
  });
  stub(SmsCounter, "findOneAndUpdate", async ({ key, count }) => {
    const n = counters.get(key) || 0;
    if (n >= count.$lt) throw Object.assign(new Error("dup"), { code: 11000 });
    counters.set(key, n + 1);
  });
  stub(SmsCounter, "findOne", async ({ key }) => ({ count: counters.get(key) || 0 }));
  stub(SmsCounter, "updateOne", async ({ key }) => counters.set(key, counters.get(key) - 1));
  stub(axios, "post", async (url, body, options) => {
    calls.push([url.split("/").pop(), body, options]);
    const a = url.endsWith("sendOtpMobile") ? msg91.send : msg91.verify;
    if (a instanceof Error) throw a;
    return { data: a };
  });
});
afterEach(() => {
  while (saved.length) {
    const [o, n, f] = saved.pop();
    o[n] = f;
  }
  for (const k of ENV) envWas[k] === undefined ? delete process.env[k] : (process.env[k] = envWas[k]);
});

const run = async (handler, body = {}, req = {}) => {
  const res = { statusCode: 200, body: null, locals: {}, set() {} };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  let error = null;
  await handler({ headers: {}, body, ...req }, res, (e) => (error = e));
  return { status: error && res.statusCode === 200 ? 500 : res.statusCode, body: res.body, error: error?.message || "" };
};
const byPhone = async (extra = {}, phone = "98765 43210") => {
  challenge = null;
  const sent = await run(requestLoginOtp, { identifier: phone });
  assert.equal(sent.error, "");
  return run(verifyLoginOtp, { identifier: phone, otp: "123456", ...extra });
};
const byEmail = async (email, extra = {}) => {
  challenge = { identifier: email, channel: "email", codeHash: hashOtp(email, "123456"), expiresAt: new Date(Date.now() + 60000), attempts: 0 };
  return run(verifyLoginOtp, { identifier: email, otp: "123456", ...extra });
};

test("the login page is told only what really works", async () => {
  const opts = async () => (await run(loginOptions)).body;
  assert.deepEqual(await opts(), { email: true, phone: true, google: "shop.apps.googleusercontent.com" });
  delete process.env.MSG91_WIDGET_TOKEN;
  assert.equal((await opts()).phone, false, "half set up = not shown");
  process.env.MSG91_WIDGET_TOKEN = "t1";
  process.env.PHONE_LOGIN_ENABLED = "";
  process.env.GOOGLE_CLIENT_ID = " ";
  assert.deepEqual(await opts(), { email: true, phone: false, google: "" });
  assert.match((await run(requestLoginOtp, { identifier: PHONE })).error, /valid email/);
  assert.equal((await run(googleLogin, { credential: "x" })).status, 503);
});

test("a new mobile customer: MSG91 sends and checks, then name + email make the account", async () => {
  const r = await byPhone();
  assert.deepEqual(calls.map((c) => c[0]), ["sendOtpMobile", "verifyOtp"]);
  assert.equal(calls[0][1].identifier, "919876543210", "MSG91 wants the number without +");
  assert.deepEqual([calls[1][1].reqId, calls[1][1].otp], ["req-1", "123456"]);
  assert.equal(r.body.needsProfile, true);
  assert.equal(r.body.token, undefined);
  for (const email of ["", "nope", undefined, { $gt: "" }]) assert.equal((await run(completeOtpSignup, { signupToken: r.body.signupToken, name: "Asha", email })).status, 400);
  const done = await run(completeOtpSignup, { signupToken: r.body.signupToken, name: "Asha", email: "Asha@Example.com" });
  assert.equal(done.status, 201);
  const [u] = users;
  assert.deepEqual([u.phone, u.isPhoneVerified, u.email, u.isEmailVerified, u.contactPhone], [PHONE, true, "asha@example.com", false, PHONE]);
  // next time: straight in, and not asked for a number
  const again = await byPhone();
  assert.ok(again.body.token);
  assert.equal(again.body.askPhone, undefined);
});

test("a slow MSG91 is waited for (it took 12.3 seconds on the live server)", async () => {
  await byPhone();
  assert.ok(calls[0][2].timeout >= 30000, "sending");
  assert.ok(calls[1][2].timeout >= 10000, "checking");
});

test("a code is good once, wrong codes are counted, and MSG91 being down isn't the customer's mistake", async () => {
  person({ phone: PHONE, isPhoneVerified: true });
  await run(requestLoginOtp, { identifier: PHONE });
  msg91.verify = { type: "error", message: "OTP not match", code: 703 };
  assert.match((await run(verifyLoginOtp, { identifier: PHONE, otp: "000000" })).error, /4 attempts left/);
  msg91.verify = new Error("timeout");
  assert.equal((await run(verifyLoginOtp, { identifier: PHONE, otp: "123456" })).status, 502);
  assert.equal(challenge.attempts, 1);
  msg91.verify = { type: "error" };
  for (let i = 0; i < 4; i += 1) await run(verifyLoginOtp, { identifier: PHONE, otp: "000000" });
  const asked = calls.length;
  msg91.verify = { type: "success" };
  assert.equal((await run(verifyLoginOtp, { identifier: PHONE, otp: "123456" })).status, 429, "five wrong tries: even the right one is refused");
  assert.equal(calls.length, asked, "and MSG91 isn't asked");
  challenge.attempts = 0;
  assert.ok((await run(verifyLoginOtp, { identifier: PHONE, otp: "123456" })).body.token);
  assert.equal((await run(verifyLoginOtp, { identifier: PHONE, otp: "123456" })).status, 400, "used already");
});

test("many guesses at the same moment can't pass the five tries", async () => {
  await run(requestLoginOtp, { identifier: PHONE });
  msg91.verify = { type: "error" };
  await Promise.all(Array.from({ length: 30 }, (_, i) => run(verifyLoginOtp, { identifier: PHONE, otp: String(100000 + i) })));
  assert.equal(calls.filter((c) => c[0] === "verifyOtp").length, 5);
});

test("a send that fails, or that MSG91 'approves' without a code, logs nobody in and isn't counted", async () => {
  for (const answer of [{ type: "error", message: "IPBlocked" }, new Error("down"), "", { type: "success", message: "r", invisibleVerified: true, "access-token": "x" }]) {
    msg91.send = answer;
    challenge = null;
    const r = await run(requestLoginOtp, { identifier: PHONE });
    assert.equal(r.status, 502);
    assert.match(r.error, /use your email/);
    assert.equal(challenge.requestId, undefined);
  }
  assert.equal(counters.get(`${indiaDay()} all`), 0);
});

test("the day's SMS limits: per number, and for the whole shop", async () => {
  for (let i = 0; i < PER_NUMBER_A_DAY; i += 1) assert.equal((await claimSms(SmsCounter, PHONE)).ok, true);
  assert.equal((await claimSms(SmsCounter, PHONE)).ok, false);
  process.env.SMS_DAILY_MAX = "12";
  assert.equal((await claimSms(SmsCounter, "+919000000001")).ok, true);
  assert.equal((await claimSms(SmsCounter, "+919000000002")).ok, true);
  const r = await run(requestLoginOtp, { identifier: "9000000003" });
  assert.equal(r.status, 429);
  assert.match(r.error, /email instead/);
  assert.equal(calls.length, 0, "nothing was sent");
  assert.equal(counters.get(`${indiaDay()} +919000000003`), 0, "their own count is given back");
  assert.equal(indiaDay(Date.UTC(2026, 11, 29, 19, 0)), "2026-12-30", "the day changes at midnight in India");
});

test("an admin or seller can't be opened with a SIM or Google; the email code still works", async () => {
  const admin = person({ phone: PHONE, isPhoneVerified: true, email: "boss@gmail.com", isEmailVerified: true, isAdmin: true });
  const r = await byPhone();
  assert.equal(r.status, 403);
  assert.equal(r.body, null);
  assert.ok((await byEmail("boss@gmail.com")).body.token);
  assert.equal((await run(googleLogin, { credential: ticket({ email: "boss@gmail.com" }) })).status, 403);
  const proof = (await byPhone({ proofOnly: true })).body.proofToken;
  assert.equal((await run(linkLogin, { proofToken: proof }, { user: admin })).status, 403);
});

test("an email that was only typed never opens that account", async () => {
  // someone signs up by mobile with another person's email …
  const typed = person({ phone: PHONE, isPhoneVerified: true, email: "ravi@example.com", isEmailVerified: false });
  // … the email's owner comes: no login, and the full number isn't told
  const r = await byEmail("ravi@example.com");
  assert.equal(r.body.usesPhone, true);
  assert.equal(r.body.token, undefined);
  assert.ok(!JSON.stringify(r.body).includes("9876543210"));
  assert.equal((await run(completeOtpSignup, { signupToken: r.body.signupToken, name: "Ravi", contactPhone: "9000000001" })).status, 409, "only after they say it isn't their number");
  const mine = await run(completeOtpSignup, { signupToken: r.body.signupToken, name: "Ravi", contactPhone: "9000000001", notMine: true });
  assert.equal(mine.status, 201);
  assert.equal(typed.email, undefined);
  assert.notEqual(String(mine.body._id), String(typed._id));
  // and it can't become a team account by that email
  const other = person({ phone: "+919111111111", isPhoneVerified: true, email: "staff@example.com" });
  assert.match((await run(addTeamMember, { email: "staff@example.com", role: "admin" }, { user: {} })).error, /never confirmed/);
  assert.match((await run(updateUser, { isAdmin: true }, { params: { id: other._id }, user: { _id: "x" } })).error, /never confirmed/);
  assert.equal(other.isAdmin, false);
});

test("…but if it is their own number, logging in with it confirms the email, and then both work", async () => {
  const me = person({ phone: PHONE, isPhoneVerified: true, email: "asha@example.com" });
  const first = await byEmail("asha@example.com");
  assert.equal((await run(linkLogin, { proofToken: first.body.signupToken }, { user: me })).status, 200);
  assert.equal(me.isEmailVerified, true);
  assert.equal(String((await byEmail("asha@example.com")).body._id), String(me._id));
});

test("an old email customer confirms a number: same account from then on, by either login", async () => {
  const old = person({ email: "old@example.com", isEmailVerified: true, contactPhone: PHONE });
  const r = await byEmail("old@example.com");
  assert.deepEqual([r.body.askPhone, r.body.confirmPhone, r.body.suggestPhone], [true, true, "9876543210"]);
  const { proofToken, ...rest } = (await byPhone({ proofOnly: true })).body;
  assert.deepEqual(rest, {}, "only the proof: no account, no token");
  assert.equal((await run(linkLogin, { proofToken }, { user: old })).status, 200);
  assert.equal(String((await byPhone()).body._id), String(old._id));
  assert.equal((await byEmail("old@example.com")).body.askPhone, undefined);
});

test("a number that is only written on an account doesn't open it", async () => {
  person({ email: "old@example.com", isEmailVerified: true, contactPhone: PHONE });
  const r = await byPhone();
  assert.equal(r.body.token, undefined);
  assert.deepEqual([r.body.needsProfile, r.body.knownNumber], [true, true]);
  assert.ok(!JSON.stringify(r.body).includes("old@"), "the page isn't told whose");
  const taken = await run(completeOtpSignup, { signupToken: r.body.signupToken, name: "Asha", email: "old@example.com" });
  assert.deepEqual([taken.status, taken.body.emailTaken], [409, true]);
});

test("joining refuses what isn't free, rubbish and old proofs", async () => {
  person({ phone: PHONE, isPhoneVerified: true });
  const me = person({ email: "me@example.com", isEmailVerified: true });
  const { proofToken } = (await byPhone({ proofOnly: true })).body;
  assert.equal((await run(linkLogin, { proofToken }, { user: me })).status, 409);
  assert.equal(me.phone, undefined);
  const login = jwt.sign({ id: "1", identifier: PHONE, channel: "phone" }, "test-only");
  const late = jwt.sign({ purpose: "proof", identifier: PHONE, channel: "phone" }, "test-only", { expiresIn: -1 });
  for (const bad of ["", "x", undefined, login, late]) assert.equal((await run(linkLogin, { proofToken: bad }, { user: me })).status, 400);
  assert.equal((await run(completeOtpSignup, { signupToken: proofToken, name: "Asha", email: "a@b.co" })).status, 401, "a proof isn't a sign-up");
});

test("new number + new email, both proved: one account with both", async () => {
  const phone = (await byPhone()).body.signupToken;
  const email = (await byEmail("new@example.com")).body.signupToken;
  const r = await run(completeOtpSignup, { signupToken: email, heldToken: phone, name: "Asha", contactPhone: "9876543210" });
  assert.equal(r.status, 201);
  assert.deepEqual([users[0].phone, users[0].isPhoneVerified, users[0].email, users[0].isEmailVerified], [PHONE, true, "new@example.com", true]);
});

test("'Later' is respected for 30 days", () => {
  const day = 24 * 3600 * 1000;
  assert.equal(shouldConfirmPhone({}), true);
  assert.equal(shouldConfirmPhone({ phoneAskedAt: new Date(Date.now() - 29 * day) }), false);
  assert.equal(shouldConfirmPhone({ phoneAskedAt: new Date(Date.now() - 31 * day) }), true);
  for (const u of [{ phone: PHONE }, { isAdmin: true }, { isSeller: true }, { isDelivery: true }]) assert.equal(shouldConfirmPhone(u), false);
});

/* ---- Google ---- */
const pair = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const thief = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const ticket = (claims = {}, { key = pair.privateKey, kid = "k1", ...opt } = {}) => {
  stub(axios, "get", async () => (calls.push(["certs"]), { headers: { "cache-control": "max-age=600" }, data: { keys: [{ ...pair.publicKey.export({ format: "jwk" }), kid: "k1" }] } }));
  forgetGoogleKeys();
  return jwt.sign({ sub: "g-1", email: "asha@gmail.com", email_verified: true, name: "Asha K", ...claims }, key, { algorithm: "RS256", keyid: kid, audience: "shop.apps.googleusercontent.com", issuer: "https://accounts.google.com", expiresIn: "1h", ...opt });
};

test("Google: a new customer gets the name filled in; next time straight in, also after changing their Gmail name", async () => {
  const r = await run(googleLogin, { credential: ticket() });
  assert.deepEqual([r.body.needsProfile, r.body.suggestName], [true, "Asha K"]);
  assert.equal((await run(completeOtpSignup, { signupToken: r.body.signupToken, name: "Asha", contactPhone: "9876543210" })).status, 201);
  assert.deepEqual([users[0].googleId, users[0].isEmailVerified], ["g-1", true]);
  assert.ok((await run(googleLogin, { credential: ticket({ email: "asha.new@gmail.com" }) })).body.token);
});

test("Google: an old email customer opens the same account", async () => {
  const old = person({ email: "asha@gmail.com", isEmailVerified: true });
  assert.equal(String((await run(googleLogin, { credential: ticket() })).body._id), String(old._id));
  assert.equal(old.googleId, "g-1");
});

test("Google: forged, foreign, old or unchecked tickets are refused", async () => {
  person({ email: "asha@gmail.com", isEmailVerified: true });
  const bad = [
    () => ticket({}, { key: thief.privateKey }),
    () => ticket({}, { audience: "someone-else" }),
    () => ticket({}, { issuer: "https://evil.example" }),
    () => ticket({}, { expiresIn: -10 }),
    () => ticket({ email_verified: false }),
    () => ticket({}, { kid: "unknown" }),
    () => (ticket(), jwt.sign({ sub: "g-1", email: "asha@gmail.com", email_verified: true, aud: "shop.apps.googleusercontent.com", iss: "https://accounts.google.com" }, pair.publicKey.export({ type: "spki", format: "pem" }), { algorithm: "HS256", keyid: "k1", allowInvalidAsymmetricKeyTypes: true })),
    () => (ticket(), "rubbish"),
    () => (ticket(), { $gt: "" }),
  ];
  for (const [i, make] of bad.entries()) {
    const r = await run(googleLogin, { credential: make() });
    assert.equal(r.status, 401, `ticket ${i}`);
    assert.equal(r.body, null);
  }
  // an address Google doesn't run: only with our own email code
  person({ email: "asha@company.example", isEmailVerified: true });
  assert.match((await run(googleLogin, { credential: ticket({ email: "asha@company.example" }) })).error, /code sent to this email/);
  assert.ok((await run(googleLogin, { credential: ticket({ email: "asha@company.example", hd: "company.example" }) })).body.token);
});

test("the Assistant tells the logins that are on", () => {
  assert.match(siteGuide({}), /no Google sign-in/);
  const both = siteGuide({ phoneLogin: true, googleLogin: true });
  assert.match(both, /SMS to your Indian mobile number/);
  assert.match(both, /Continue with Google/);
  assert.ok(!/no Google sign-in|login stays the email code|%LOGIN%|%NUMBER%/.test(both));
  assert.ok(!/%LOGIN%|%NUMBER%/.test(siteGuide({})));
});

test("(30 Dec 2026) a product address with a wrong id is 'not found', not a crash", async () => {
  const { getProductFullById } = await import("../controllers/productControler.js");
  const r = await run(getProductFullById, {}, { params: { id: "123" }, query: {} });
  assert.deepEqual([r.status, r.body.message, r.error], [404, "Product not found", ""]);
});
