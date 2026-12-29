import asyncHandler from "express-async-handler";
import { deleteStoredFile } from "../utils/imageStorage.js";
import generateToken from "../utils/generateToken.js";
import User from "../models/userModel.js";
import Product, { REVIEW_VOTERS_HIDDEN } from "../models/productModel.js";
import jwt from "jsonwebtoken";
import OtpChallenge from "../models/otpChallengeModel.js";
import { checkWidgetOtp, deliverOtp, phoneLoginEnabled, startWidgetOtp, widgetSends } from "../services/otpSender.js";
import {
  normalizeIdentifier,
  generateOtp,
  hashOtp,
  otpMatches,
  maskIdentifier,
  OTP_TTL_MS,
  RESEND_COOLDOWN_MS,
  MAX_VERIFY_ATTEMPTS,
} from "../utils/otp.js";
import { claimOtpSend, releaseOtpSend, storeOtpCode } from "../utils/scOtpClaim.js";
import Subscription from "../models/subscriptionModel.js";
import Order from "../models/orderModel.js";
import { siteAddress, withScheme } from "../utils/siteAddress.js";
import { mailer, fromAddress } from "../utils/mailer.js";
import ShippingCost from "../models/shippingcostModel.js";
import { addressProblem } from "../utils/address.js";
import { cleanContactPhone, PHONE_MSG, setOffers, shouldAskPhone, suggestedPhone } from "../utils/contactPhone.js";
import SmsCounter from "../models/smsCounterModel.js";
import { claimSms } from "../utils/smsCaps.js";
import { readGoogleTicket } from "../utils/googleToken.js";
import { emailOnly, numberToConfirm, onlyTyped, shouldConfirmPhone, TEAM_MSG } from "../utils/loginRules.js";
import path from "path";
import fs from "fs";
import crypto from "crypto";
/* ===================== OTP LOGIN (email or phone) =====================
 * 1. POST /api/users/otp/request  { identifier }       -> code sent
 * 2. POST /api/users/otp/verify   { identifier, otp }  -> logged in, or
 *    { needsProfile, signupToken } when no account exists yet
 * 3. POST /api/users/otp/complete { signupToken, name, contactPhone, whatsappOffers } -> account created
 *    (25 Dec 2026: the mobile number is how we reach them; it is not a login name and is not checked with a code)
 *
 * (29 Dec 2026) The mobile number is the main login, Google and the email code are the other two (the owner's wish).
 * GET  /api/users/login-options  -> which of them are switched on; the login page shows only those
 * POST /api/users/google { credential } -> the same answers as /otp/verify
 * POST /api/users/link-login { proofToken } (logged in) -> puts a second proved login on the same account
 * Who may log in how: utils/loginRules.js
 */

const authPayload = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  isAdmin: user.isAdmin,
  isSeller: user.isSeller,
  isDelivery: user.isDelivery,
  subscription: user.subscription,
  token: generateToken(user._id),
});

const findUserByIdentifier = (identifier, channel) =>
  User.findOne(channel === "email" ? { email: identifier } : { phone: identifier });

const googleClientId = () => String(process.env.GOOGLE_CLIENT_ID || "").trim();

// @desc   Which logins the page may offer
// @route  GET /api/users/login-options
// @access Public
const loginOptions = (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ email: true, phone: phoneLoginEnabled(), google: googleClientId() });
};

// a login that was proved (a code typed, or Google's ticket), kept by the page for up to 15 minutes
const proofFor = (purpose, { identifier, channel, googleId }) =>
  jwt.sign({ purpose, identifier, channel, ...(googleId ? { googleId } : {}) }, process.env.JWT_SECRET, { expiresIn: "15m" });
const readProof = (token, purposes) => {
  try {
    const d = jwt.verify(String(token || ""), process.env.JWT_SECRET);
    return purposes.includes(d?.purpose) && d.identifier && d.channel ? d : null;
  } catch {
    return null;
  }
};

const parseIdentifier = (req, res) => {
  const parsed = normalizeIdentifier(req.body.identifier);
  if (!parsed || (parsed.channel === "phone" && !phoneLoginEnabled())) {
    res.status(400);
    throw new Error(
      phoneLoginEnabled()
        ? "Enter a valid email address or 10-digit mobile number"
        : "Enter a valid email address",
    );
  }
  return parsed;
};

// @desc   Send a login OTP to an email or mobile number
// @route  POST /api/users/otp/request
// @access Public
const requestLoginOtp = asyncHandler(async (req, res) => {
  const { identifier, channel } = parseIdentifier(req, res);
  const now = Date.now();

  // (14 Dec 2026) the 30-second gap and the 5-per-15-minutes cap are claimed in one database step before sending
  // (utils/scOtpClaim.js). They were read, the email sent, and only then saved — so many requests at the same moment
  // all got through and flooded one inbox with codes, and two first-time requests together ended in a 500.
  const claim = await claimOtpSend(OtpChallenge, { identifier, channel, now });
  if (!claim.ok) {
    res.status(429);
    throw new Error(claim.message);
  }

  // an SMS costs money: the day's limits, per number and for the whole shop
  const sms = channel === "phone" ? await claimSms(SmsCounter, identifier, now) : null;
  if (sms && !sms.ok) {
    await releaseOtpSend(OtpChallenge, { identifier, now, previousSentAt: claim.previousSentAt }).catch(() => {});
    res.status(429);
    throw new Error(sms.message);
  }

  const byWidget = channel === "phone" && widgetSends(); // MSG91 makes the code itself
  const code = byWidget ? "" : generateOtp();
  let requestId = "";

  // Deliver first: if sending fails no code is stored, the claim is given back, and the user can retry.
  try {
    if (byWidget) requestId = await startWidgetOtp(identifier);
    else await deliverOtp(channel, identifier, code);
  } catch (err) {
    await sms?.undo().catch(() => {});
    await releaseOtpSend(OtpChallenge, { identifier, now, previousSentAt: claim.previousSentAt }).catch(() => {});
    res.status(err.status || 502);
    throw err;
  }

  await storeOtpCode(OtpChallenge, {
    identifier,
    channel,
    ...(byWidget ? { requestId } : { codeHash: hashOtp(identifier, code) }),
    expiresAt: new Date(now + OTP_TTL_MS),
  });

  res.json({
    message: `Code sent to ${maskIdentifier(identifier, channel)}`,
    channel,
    resendAfter: RESEND_COOLDOWN_MS / 1000,
  });
});

// @desc   Verify a login OTP; logs in an existing user or starts signup
// @route  POST /api/users/otp/verify
// @access Public
const verifyLoginOtp = asyncHandler(async (req, res) => {
  const { identifier, channel } = parseIdentifier(req, res);
  const otp = String(req.body.otp || "").trim();

  const challenge = await OtpChallenge.findOne({ identifier });

  if (!(challenge?.codeHash || challenge?.requestId) || challenge.expiresAt < new Date()) {
    res.status(400);
    throw new Error("Code expired or not requested. Please request a new one.");
  }

  if (challenge.attempts >= MAX_VERIFY_ATTEMPTS) {
    res.status(429);
    throw new Error("Too many wrong attempts. Please request a new code.");
  }

  const wrongCode = (attempts) => {
    const left = MAX_VERIFY_ATTEMPTS - attempts;
    res.status(400);
    throw new Error(
      left > 0
        ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`
        : "Too many wrong attempts. Please request a new code.",
    );
  };

  if (challenge.requestId) {
    if (!/^\d{4,8}$/.test(otp)) {
      res.status(400);
      throw new Error("Enter the code from the SMS.");
    }
    // the try is counted first, in one database step, so many guesses at the same moment can't pass the limit
    const { requestId } = challenge;
    const mine = await OtpChallenge.findOneAndUpdate(
      { identifier, requestId, attempts: { $lt: MAX_VERIFY_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { returnDocument: "after" },
    );
    if (!mine) wrongCode(MAX_VERIFY_ATTEMPTS);
    let good;
    try {
      good = await checkWidgetOtp(requestId, otp);
    } catch (err) {
      await OtpChallenge.updateOne({ identifier, requestId, attempts: { $gt: 0 } }, { $inc: { attempts: -1 } }).catch(() => {}); // MSG91 didn't answer: not their mistake
      res.status(err.status || 502);
      throw err;
    }
    if (!good) wrongCode(mine.attempts);
    // Single use: only one request can take it off
    const used = await OtpChallenge.findOneAndUpdate({ identifier, requestId }, { $unset: { requestId: 1, expiresAt: 1 } });
    if (!used) {
      res.status(400);
      throw new Error("Code expired or not requested. Please request a new one.");
    }
  } else {
    if (!otpMatches(identifier, otp, challenge.codeHash)) {
      challenge.attempts += 1;
      await challenge.save();
      wrongCode(challenge.attempts);
    }

    // Single use: clear the code but keep the doc so send rate limits still apply.
    challenge.codeHash = undefined;
    challenge.expiresAt = undefined;
    await challenge.save();
  }

  // a logged-in customer confirming a number: only the proof, never somebody else's account
  if (req.body.proofOnly === true) return res.json({ proofToken: proofFor("proof", { identifier, channel }) });
  return answerLogin(res, { identifier, channel });
});

// What a proved email, number or Google ticket gets: the login, a question, or the start of a new account
const answerLogin = async (res, { identifier, channel, googleId, suggestName }) => {
  const byGoogle = googleId ? await User.findOne({ googleId }) : null;
  const user = byGoogle || (await findUserByIdentifier(identifier, channel));

  // name "temp" = half-finished signup from the old flow: ask for the name again.
  if (user && user.name !== "temp") {
    if ((channel === "phone" || googleId) && emailOnly(user)) {
      res.status(403);
      throw new Error(TEAM_MSG);
    }
    // the email was only typed on a mobile account: proving the email doesn't open that account
    if (channel === "email" && !byGoogle && onlyTyped(user)) {
      return res.json({
        usesPhone: true,
        phoneHint: maskIdentifier(user.phone, "phone"),
        signupToken: proofFor("signup", { identifier, channel, googleId }),
        suggestName,
        channel,
      });
    }
    if (channel === "phone") user.isPhoneVerified = true;
    else if (user.email === identifier) user.isEmailVerified = true;
    if (googleId && !user.googleId) user.googleId = googleId;
    user.lastLoginAt = new Date();
    await user.save({ validateBeforeSave: false });
    // mobile login is on: ask them to confirm a number, so they can log in with it from now on
    if (phoneLoginEnabled()) {
      const askPhone = shouldConfirmPhone(user);
      return res.json({ ...authPayload(user), ...(askPhone ? { askPhone, confirmPhone: true, suggestPhone: numberToConfirm(user) } : {}) });
    }
    // a customer from before the number was asked for: the login page asks once ("Later" is fine)
    const askPhone = shouldAskPhone(user);
    return res.json({ ...authPayload(user), ...(askPhone ? { askPhone, suggestPhone: suggestedPhone(user) } : {}) });
  }

  // New user: hand back a short-lived token proving this identifier was verified.
  // (a number that is on somebody's email account, not proved: the page says how to put the two together)
  const knownNumber = channel === "phone" ? Boolean(await User.exists({ contactPhone: identifier })) : undefined;
  res.json({ needsProfile: true, signupToken: proofFor("signup", { identifier, channel, googleId }), channel, suggestName, knownNumber });
};

// @desc   Log in or sign up with Google
// @route  POST /api/users/google  { credential }
// @access Public
const googleLogin = asyncHandler(async (req, res) => {
  const clientId = googleClientId();
  if (!clientId) {
    res.status(503);
    throw new Error("Google login isn't available yet. Please use your email.");
  }
  let g;
  try {
    g = await readGoogleTicket(req.body?.credential, clientId);
  } catch (err) {
    console.error("[google login] couldn't reach Google:", err.message);
    res.status(502);
    throw new Error("Couldn't reach Google just now. Please try again, or use your email.");
  }
  if (!g) {
    res.status(401);
    throw new Error("Google login didn't work. Please try again.");
  }
  // an address Google doesn't run itself: known here already, or proved with our own email code
  if (!g.sure && !(await User.exists({ googleId: g.googleId }))) {
    res.status(400);
    throw new Error("Please log in with a code sent to this email instead.");
  }
  return answerLogin(res, { identifier: g.email, channel: "email", googleId: g.googleId, suggestName: g.name });
});

// @desc   Put a second proved login (a number or an email) on the account that is logged in
// @route  POST /api/users/link-login  { proofToken }
// @access Private
const linkLogin = asyncHandler(async (req, res) => {
  const proof = readProof(req.body?.proofToken, ["proof", "signup"]);
  if (!proof) {
    res.status(400);
    throw new Error("That took too long. Please ask for a new code.");
  }
  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }
  if (emailOnly(user)) {
    res.status(403);
    throw new Error(TEAM_MSG);
  }
  const { identifier, channel } = proof;
  const refuse = (msg) => {
    res.status(409);
    throw new Error(msg);
  };
  if (channel === "phone") {
    if (user.phone && user.phone !== identifier) refuse("This account already logs in with another mobile number.");
    if (await User.exists({ phone: identifier, _id: { $ne: user._id } })) refuse("This mobile number already has its own IDENTEE account.");
    user.phone = identifier;
    user.isPhoneVerified = true;
    if (!user.contactPhone) user.contactPhone = identifier;
  } else {
    if (user.email && user.email !== identifier && user.isEmailVerified) refuse("This account already logs in with another email.");
    if (await User.exists({ email: identifier, _id: { $ne: user._id } })) refuse("This email already has its own IDENTEE account.");
    user.email = identifier;
    user.isEmailVerified = true;
    if (proof.googleId && !user.googleId && !(await User.exists({ googleId: proof.googleId }))) user.googleId = proof.googleId;
  }
  try {
    await user.save({ validateBeforeSave: false });
  } catch (err) {
    if (err?.code === 11000) refuse("Another IDENTEE account already uses it.");
    throw err;
  }
  res.json(authPayload(user));
});

// @desc   Create the account for a verified identifier
// @route  POST /api/users/otp/complete
// @access Public (requires signupToken from verify)
const completeOtpSignup = asyncHandler(async (req, res) => {
  const decoded = readProof(req.body.signupToken, ["signup"]);
  if (!decoded) {
    res.status(401);
    throw new Error("Your verification expired. Please log in again.");
  }

  const name = String(req.body.name || "").trim();
  if (name.length < 2 || name.length > 50) {
    res.status(400);
    throw new Error("Please enter your name (2–50 characters)");
  }
  // The shop's page always sends the number. A page opened before this release doesn't know it: that sign-up still
  // works, and the number is asked for at the next login.
  const contactPhone = cleanContactPhone(req.body.contactPhone);
  if (req.body.contactPhone !== undefined && !contactPhone) {
    res.status(400);
    throw new Error(PHONE_MSG);
  }

  const { identifier, channel, googleId } = decoded;

  // Double submit / race: the account may already exist — just log in.
  const existing = await findUserByIdentifier(identifier, channel);
  if (existing && (channel === "phone" || googleId) && emailOnly(existing)) {
    res.status(403);
    throw new Error(TEAM_MSG);
  }
  if (existing && channel === "email" && onlyTyped(existing)) {
    // their email was typed on somebody else's mobile account. They said "that isn't my number": the email is
    // taken off that account (its owner still logs in with the number) and is theirs from here on.
    if (req.body.notMine !== true) {
      res.status(409);
      throw new Error("This email is on an account that logs in with a mobile number.");
    }
    existing.email = undefined;
    try {
      await existing.save({ validateBeforeSave: false });
    } catch (err) {
      // (a database that still has the old email index allows one account without an email only:
      // scripts/migrateUserAuthIndexes.js)
      console.error("[login] couldn't free an email:", err.message);
      res.status(409);
      throw new Error("We couldn't free this email. Please contact us and we'll sort it out.");
    }
  } else if (existing) {
    if (existing.name === "temp") {
      // Legacy half-finished signup: claim it (its old password is discarded).
      existing.name = name;
      existing.password = undefined;
      existing.otp = undefined;
      existing.expiresAt = undefined;
    }
    existing[channel === "email" ? "isEmailVerified" : "isPhoneVerified"] = true;
    existing.lastLoginAt = new Date();
    if (contactPhone && !existing.contactPhone) {
      existing.contactPhone = contactPhone;
      setOffers(existing, req.body.whatsappOffers);
    }
    await existing.save({ validateBeforeSave: false });
    return res.json(authPayload(existing));
  }

  // the other login, when it was proved too (a new number, then "I already have an account" with a new email)
  const held = readProof(req.body.heldToken, ["signup", "proof"]);
  const other = held && held.channel !== channel && !(await findUserByIdentifier(held.identifier, held.channel)) ? held : null;

  // a mobile sign-up also gives an email, for the order emails. It isn't checked, so it opens nothing (loginRules.js)
  let typedEmail = "";
  if (channel === "phone" && !other) {
    const parsed = normalizeIdentifier(req.body.email);
    typedEmail = parsed?.channel === "email" && parsed.identifier.length <= 254 ? parsed.identifier : "";
    if (!typedEmail) {
      res.status(400);
      throw new Error("Enter a valid email address");
    }
    if (await User.exists({ email: typedEmail })) {
      return res.status(409).json({ emailTaken: true, message: "This email already has an IDENTEE account." });
    }
  }
  const phone = channel === "phone" ? identifier : other?.channel === "phone" ? other.identifier : "";
  const email = channel === "email" ? identifier : other?.channel === "email" ? other.identifier : typedEmail;

  const fields = {
    name,
    email,
    isEmailVerified: !typedEmail,
    ...(phone ? { phone, isPhoneVerified: true } : {}),
    ...(googleId || other?.googleId ? { googleId: googleId || other.googleId } : {}),
    ...(contactPhone || phone ? { contactPhone: contactPhone || phone } : {}),
    addresses: [],
    lastLoginAt: new Date(),
  };
  setOffers(fields, req.body.whatsappOffers);
  let user;
  try {
    user = await User.create(fields);
  } catch (err) {
    if (err?.code !== 11000) throw err;
    // pressed twice at the same moment: the first one made the account
    user = await findUserByIdentifier(identifier, channel);
    if (!user || (channel === "email" && onlyTyped(user))) {
      res.status(409);
      throw new Error("Another account already uses this email or number.");
    }
    return res.json(authPayload(user));
  }

  res.status(201).json(authPayload(user));
});

// @desc   A customer from before 25 Dec 2026 gives a mobile number at login, or says "Later"
// @route  POST /api/users/contact-phone  { contactPhone, whatsappOffers } or { later: true }
// @access Private
const saveContactPhone = asyncHandler(async (req, res) => {
  const later = req.body?.later === true;
  const contactPhone = later ? "" : cleanContactPhone(req.body?.contactPhone);
  if (!later && !contactPhone) {
    res.status(400);
    throw new Error(PHONE_MSG);
  }
  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }
  if (later) user.contactPhoneAskedAt = user.phoneAskedAt = new Date();
  else {
    user.contactPhone = contactPhone;
    setOffers(user, req.body.whatsappOffers);
  }
  // (an old account may hold an address that today's rules refuse: that must not stop the number)
  await user.save({ validateBeforeSave: false });
  res.json({ ok: true });
});

// @desc Delete user's profile picture
// @route DELETE /api/users/profile-picture
// @access Private
const deleteProfilePicture = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  if (user.profilePicture && !user.profilePicture.includes("default-profile")) {
    await deleteStoredFile(user.profilePicture);
  }

  user.profilePicture = "/images/default-profile.png";
  await user.save();

  res.status(200).json({ message: "Profile picture deleted" });
});

// ROUTER:
// router.post("/resetPassword", resetPasswordWithOtp); // No change needed here
// @desc Get user profile
// @route GET /api/users/profile
// @access Private
// const getUserProfile = asyncHandler(async (req, res) => {
//   const user = await User.findById(req.user._id);

//   if (user) {
//     res.json({
//       _id: user._id,
//       name: user.name,
//       email: user.email,
//       lastName: user.lastName,
//       gender: user.gender,
//       dateOfBirth: user.dateOfBirth,
//       isAdmin: user.isAdmin,
//       profilePicture: user.profilePicture,
//       isDelivery: user.isDelivery,
//       addresses: user.addresses,
//       subscription: user.subscription,
//       isSubscribed: user.isSubscribed,
//     });
//   } else {
//     res.status(404);
//     throw new Error("User not found");
//   }
// });

// @desc Get user profile with full subscription details
// @route GET /api/users/profile
// @access Private
const getUserProfile = asyncHandler(async (req, res) => {
  // Find user and populate subscription details
  const user = await User.findById(req.user._id)
    .populate(
      "subscription.subscriptionId",
      "title description offers price discountPercent startDate endDate",
    )
    .select("-password");

  if (user) {
    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      contactPhone: user.contactPhone || "",
      whatsappOffers: Boolean(user.whatsappOffers),
      lastName: user.lastName,
      gender: user.gender,
      dateOfBirth: user.dateOfBirth,
      isAdmin: user.isAdmin,
      profilePicture: user.profilePicture,
      isDelivery: user.isDelivery,
      addresses: user.addresses,
      subscription: user.subscription
        ? {
            subscriptionId: user.subscription.subscriptionId?._id,
            title: user.subscription.subscriptionId?.title,
            description: user.subscription.subscriptionId?.description,
            offers: user.subscription.subscriptionId?.offers,
            planName: user.subscription.planName,
            price: user.subscription.price,
            discountPercent: user.subscription.discountPercent,
            isActive: user.subscription.isActive,
            startDate: user.subscription.startDate,
            endDate: user.subscription.endDate,
          }
        : null,
      isSubscribed: user.isSubscribed,
    });
  } else {
    res.status(404);
    throw new Error("User not found");
  }
});

// @desc Update user profile
// @route PUT /api/users/profile
// @access Private
// (14 Dec 2026) The new picture is stored before the profile is checked. A refused save (a state we don't deliver
// to, a bad address) used to leave that picture on the server for good, so the same request sent again and again
// filled the disk. Now a save that fails before it is written takes its new picture away again.
const updateUserProfile = asyncHandler(async (req, res) => {
  try {
    await saveProfile(req, res);
  } catch (err) {
    if (!res.locals.profileSaved && req.file?.path) await deleteStoredFile(req.file.path); // never throws
    throw err;
  }
});

const saveProfile = async (req, res) => {
  const user = await User.findById(req.user._id);

  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  // Store old profile picture path BEFORE any changes
  const oldProfilePicture = user.profilePicture;

  /* ---------- BASIC FIELDS ---------- */
  // email/phone are login identifiers verified by OTP, so they can't be
  // changed here (that would let anyone claim an unverified address).
  // a blank name never replaces a real one (a page that failed to load would send "")
  if (typeof req.body.name === "string" && req.body.name.trim()) user.name = req.body.name;
  user.lastName = req.body.lastName ?? user.lastName;
  // (14 Dec 2026) "Prefer not to say" sends an empty gender — that now clears
  // it (it used to be impossible to remove a gender once saved).
  if (req.body.gender !== undefined) {
    const g = String(req.body.gender).trim();
    user.gender = g === "" ? undefined : g;
  }
  user.dateOfBirth = req.body.dateOfBirth ?? user.dateOfBirth;
  // (25 Dec 2026) the mobile number: changed or taken off (empty) by the customer; not sent = left as it is
  if (req.body.contactPhone !== undefined) {
    const typed = String(req.body.contactPhone).trim();
    const number = cleanContactPhone(typed);
    if (typed && !number) {
      res.status(400);
      throw new Error(PHONE_MSG);
    }
    user.contactPhone = number || undefined;
    if (!number) {
      user.contactPhoneAskedAt = new Date(); // they took it off: not asked again
      setOffers(user, false);
    }
  }
  setOffers(user, req.body.whatsappOffers);

  /* ---------- ADDRESSES ---------- */
  if (req.body.addresses) {
    let addresses =
      typeof req.body.addresses === "string"
        ? JSON.parse(req.body.addresses)
        : req.body.addresses;

    addresses = addresses.map((addr) => ({
      ...addr,
      pin: addr.pin ? Number(addr.pin) : null,
      phoneNumber: addr.phoneNumber ? Number(addr.phoneNumber) : null,
    }));

    if (!addresses.some((a) => a.isDefault) && addresses.length > 0) {
      addresses[0].isDefault = true;
    }

    // ✅ NEW — validate every address's state against the live ShippingCost
    // rules before saving. The frontend Account page now uses a <select>
    // fed from this same collection, so normal usage can't produce a bad
    // state string — but a direct API call still could, and a bad state
    // saved here is exactly what silently broke checkout later (the
    // "Shipping not available for state: X" error, or the address
    // slipping through with an unmatched state entirely). Reject up front
    // instead of saving addresses that can never actually be delivered to.
    const shippingSettings = await ShippingCost.findOne();
    const validStates = (shippingSettings?.shippingRules || []).map((r) =>
      r.state.trim().toLowerCase(),
    );

    if (validStates.length > 0) {
      const invalidAddress = addresses.find(
        (addr) =>
          !addr.state || !validStates.includes(addr.state.trim().toLowerCase()),
      );
      if (invalidAddress) {
        res.status(400);
        throw new Error(
          `"${invalidAddress.state || "(empty)"}" is not a state we currently deliver to. Please select a valid state.`,
        );
      }
    }
    // If no shipping rules are configured at all yet, skip this check —
    // there's nothing to validate against, and blocking address saves
    // entirely in that case would be worse than letting them through.

    // Validate new/edited addresses only, so an old saved address that
    // predates these rules doesn't block every profile save.
    const fieldsKey = (a) =>
      ["doorNo", "street", "nearestLandmark", "city", "state", "pin", "phoneNumber"]
        .map((k) => String(a?.[k] ?? "").trim())
        .join("|");
    const unchanged = new Set((user.addresses || []).map(fieldsKey));
    for (const addr of addresses) {
      if (unchanged.has(fieldsKey(addr))) continue;
      const problem = addressProblem(addr);
      if (problem) {
        res.status(400);
        throw new Error(problem);
      }
    }

    user.addresses = addresses;
  }

  /* ---------- PROFILE IMAGE ---------- */
  if (req.file) {
    // Set new profile picture path
    user.profilePicture = req.file.path;
  }

  // Save the updated user FIRST
  const updatedUser = await user.save();
  res.locals.profileSaved = true; // (14 Dec 2026) the new picture is in use from here on

  /* ---------- DELETE OLD IMAGE AFTER SUCCESSFUL SAVE ---------- */
  // Only delete old image if:
  // 1. A new file was uploaded
  // 2. Old picture exists and is not default
  // 3. Old picture is different from new picture
  if (
    req.file &&
    oldProfilePicture &&
    !oldProfilePicture.includes("default-profile") &&
    oldProfilePicture !== updatedUser.profilePicture
  ) {
    await deleteStoredFile(oldProfilePicture); // never throws
  }

  res.json({
    _id: updatedUser._id,
    name: updatedUser.name,
    email: updatedUser.email,
    phone: updatedUser.phone,
    profilePicture: updatedUser.profilePicture,
    addresses: updatedUser.addresses,
    isAdmin: updatedUser.isAdmin,
    isSeller: updatedUser.isSeller,
    isDelivery: updatedUser.isDelivery,
    token: generateToken(updatedUser._id),
  });
};

// (14 Dec 2026) a yes/no tick from the admin page: true/false (or "true"/"false"); anything else = not sent
export const tickValue = (v) => (v === true || v === "true" ? true : v === false || v === "false" ? false : undefined);
// full admin access = what the admin-only pages accept (middleware/authMiddleware.js adminOnly)
export const fullAdmin = (u) => Boolean(u?.isAdmin && !u?.isSeller);
const UNPROVED_TEAM = "This email was typed on a mobile account and never confirmed. Ask the person to log in once with an email code, then try again.";

// @desc Update user user
// @route PUT /api/users/:id
// @access Private/Admin

// Admin access is given and taken here (Admin → Customers → Edit). Two rules keep the shop
// from being locked out: an admin can't take away their own admin access, and the last
// admin can't be removed.
// (14 Dec 2026) An admin who is also a seller is refused by every admin-only page (middleware adminOnly), and the
// website treats them as a seller. Ticking "Seller" on an admin used to be allowed with no warning — on your own
// account or the only other admin it locked the shop out of its admin pages (only a database edit could undo it).
// The guard missed `isAdmin: "false"` sent as text too. Now: the ticks are read strictly as yes/no, an account is
// an admin OR a seller (not both), and "losing full admin access" (by either tick) follows the two rules above.
const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);

  if (user) {
    const next = {
      isAdmin: tickValue(req.body.isAdmin) ?? Boolean(user.isAdmin),
      isSeller: tickValue(req.body.isSeller) ?? Boolean(user.isSeller),
      isDelivery: tickValue(req.body.isDelivery) ?? Boolean(user.isDelivery),
      hideUserManagement: tickValue(req.body.hideUserManagement) ?? Boolean(user.hideUserManagement),
    };
    if (next.isAdmin && next.isSeller) {
      res.status(400);
      throw new Error("Someone can be an admin or a seller, not both. An admin already has full access — untick Seller.");
    }
    // (29 Dec 2026) an email that was only typed at a mobile sign-up: whoever holds that number would get the access
    if ((next.isAdmin || next.isSeller) && !emailOnly(user) && onlyTyped(user)) {
      res.status(400);
      throw new Error(UNPROVED_TEAM);
    }
    const losesAdmin = fullAdmin(user) && !fullAdmin(next);
    if (losesAdmin && String(user._id) === String(req.user._id)) {
      res.status(400);
      throw new Error("You can't remove your own admin access. Ask another admin to do it.");
    }
    if (losesAdmin && (await User.countDocuments({ isAdmin: true, isSeller: { $ne: true } })) <= 1) {
      res.status(400);
      throw new Error("This is the only admin. Make someone else an admin first.");
    }
    user.name = req.body.name || user.name;
    // (14 Dec 2026) the email is checked before it is saved (the model already trims it and puts it in small letters):
    // anything was accepted as an email, and one already on another account ended in an unexplained 500.
    if (req.body.email) {
      const email = String(req.body.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400);
        throw new Error("Enter a valid email address.");
      }
      if (email !== user.email && (await User.exists({ email, _id: { $ne: user._id } }))) {
        res.status(409);
        throw new Error("Another account already uses this email.");
      }
      user.email = email;
    }
    user.isAdmin = next.isAdmin;
    user.isDelivery = next.isDelivery;
    user.isSeller = next.isSeller;
    user.hideUserManagement = next.hideUserManagement;

    const updatedUser = await user.save();
    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      isAdmin: updatedUser.isAdmin,
      isDelivery: updatedUser.isDelivery,
      isSeller: updatedUser.isSeller,
      hideUserManagement: updatedUser.hideUserManagement,
    });
  } else {
    res.status(404);
    throw new Error("User not found");
  }
});

// @desc Get All users
// @route GET /api/users
// @access Private/admin
// const getUsers = asyncHandler(async (req, res) => {
//   const users = await User.find({}).populate(
//     "orderHistory",
//     "totalPrice isPaid createdAt _id"
//   );
//   res.json(users);
// });

const getUsers = asyncHandler(async (req, res) => {
  // (14 Dec 2026) admins only now (routes/userRoutes.js); the old login-code field is never sent
  const users = await User.find({}).select("-password -otp");

  const usersWithOrderCount = await Promise.all(
    users.map(async (user) => {
      const orderCount = await Order.countDocuments({ user: user._id });

      return {
        ...user.toObject(),
        orderCount,
      };
    }),
  );

  res.json(usersWithOrderCount);
});

// @desc Get user by ID
// @route GET /api/users/:id
// @access Private/admin
const getUserByID = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select("-password");
  if (user) {
    // (14 Dec 2026) the whole customer record (email, phone, addresses) used to be printed to the server log here
    res.json(user);
  } else {
    res.status(404);
    throw new Error("User not found");
  }
});
// @desc Delete User
// @route DELETE /api/users/:id
// @access Private/admin
const deleteUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (user) {
    // an admin account is not deleted by accident: not your own, and not while it still has admin access
    if (String(user._id) === String(req.user._id)) {
      res.status(400);
      throw new Error("You can't delete your own account from here.");
    }
    if (user.isAdmin) {
      res.status(400);
      throw new Error("This person is an admin. Remove their admin access first, then delete.");
    }
    // An order still in progress needs its customer (status emails, delivery, a return being handled). Once every
    // order is finished, the account can go: the orders stay — each keeps the name, email, phone and address it was
    // placed with (shippingAddress), and its invoice its own copy — so the shop's records are complete.
    // (It used to refuse any customer with orders at all, even delivered ones — 21 Oct 2026.)
    const IN_PROGRESS = ["CREATED", "CONFIRMED", "PACKED", "OUT_FOR_DELIVERY", "RETURN_APPROVED"];
    const open = await Order.countDocuments({ user: user._id, orderStatus: { $in: IN_PROGRESS } });
    if (open) {
      res.status(400);
      throw new Error(`This customer has ${open} order${open === 1 ? "" : "s"} still in progress. Finish ${open === 1 ? "it" : "them"} first (delivered, cancelled or return completed), then delete the account.`);
    }
    const kept = await Order.countDocuments({ user: user._id });
    await user.deleteOne({ _id: req.params.id });
    res.json({ message: kept ? `Account deleted. Their ${kept} finished order${kept === 1 ? " is" : "s are"} kept.` : "Account deleted." });
  } else {
    res.status(404);
    throw new Error("User not found");
  }
});
// @desc Add or Remove from Favorites
// @route POST /api/products/favorites/:id
// @access Private
const toggleFavorite = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  // (14 Dec 2026) the saved tees come without their reviews' voter ids (helpfulBy / notHelpfulBy)
  const product = await Product.findById(req.params.id).select(REVIEW_VOTERS_HIDDEN);
  const user = await User.findById(userId).populate({ path: "favorites", select: REVIEW_VOTERS_HIDDEN });

  if (!product) {
    res.status(404);
    throw new Error("Product not found");
  }

  const isFavorite = user.favorites.some(
    (item) => item._id.toString() === product._id.toString(),
  );

  if (isFavorite) {
    user.favorites = user.favorites.filter(
      (item) => item._id.toString() !== product._id.toString(),
    );
    await user.save();
    res
      .status(200)
      .json({ message: "Removed from favorites", favorites: user.favorites });
  } else {
    user.favorites.push(product);
    await user.save();
    res
      .status(200)
      .json({ message: "Added to favorites", favorites: user.favorites });
  }
});

// @desc Get user favorites
// @route GET /api/products/favorites
// @access Private
const getFavorites = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  // Check if the user exists and populate favorites
  const user = await User.findById(userId)
    .select("favorites")
    .populate({ path: "favorites", select: REVIEW_VOTERS_HIDDEN }); // (14 Dec 2026) no review voter ids
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  res.status(200).json(user.favorites);
});
// @desc Get logged-in user's cart items (populated)
// @route GET /api/users/cart
// @access Private
const getCart = asyncHandler(async (req, res) => {
  // (14 Dec 2026) stock per size comes too: the cart page caps + at the stock left (CartPage getMaxStock), but it
  // never got the stock, so the cap was always 99 and the server refused the extra pieces later.
  const user = await User.findById(req.user._id)
    .populate("cartItems.product", "brandname images price productdetails.stockBySize")
    .populate("cartItems.customization", "name garmentType color size mockups orderedAt players fromReady fromWall");
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }
  res.json(user.cartItems);
});

// @desc Activate user subscription after payment
// @route POST /api/users/subscribe
// @access Private

// ── Add a team member by email (Admin → Customers → "Add an admin") ──────────────────────────────────────────────
// No account with that email yet: it is made now, with the access ticked, so their first login (a code sent to the
// email — no password) goes straight in. An account already there: it gets the access. Either way they are emailed
// how to log in; if the email can't be sent, the access is still given and the admin is told.
const TEAM_ROLES = {
  admin: { field: "isAdmin", label: "an admin" },
  seller: { field: "isSeller", label: "a seller" },
  delivery: { field: "isDelivery", label: "a delivery person" },
};
// where the team logs in: the admin website (ADMIN_URL in .env, e.g. https://admin.identee.co.in) once the shop and
// the admin are two websites; until it is set, the shop's address (the admin pages are still part of it)
const teamAddress = async () => withScheme(process.env.ADMIN_URL) || siteAddress();
// @desc   Give admin / seller / delivery access to an email (making the account if needed)
// @route  POST /api/users/team   { email, name?, role: "admin" | "seller" | "delivery" }
// @access Admin only
const addTeamMember = asyncHandler(async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const name = String(req.body.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
  // (14 Dec 2026) a missing or misspelt role (e.g. "sellers") used to give full ADMIN access, and "constructor" (a
  // built-in name every object has) got through too. Now only admin / seller / delivery are accepted.
  const role = String(req.body.role || "");
  if (!Object.hasOwn(TEAM_ROLES, role)) {
    res.status(400);
    throw new Error("Choose admin, seller or delivery.");
  }
  const { field, label } = TEAM_ROLES[role];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400);
    throw new Error("Enter a valid email address.");
  }
  let user = await User.findOne({ email });
  const created = !user;
  if (user) {
    if (user[field]) {
      res.status(400);
      throw new Error(`${user.name || email} is already ${label}.`);
    }
    // (14 Dec 2026) an admin who is also a seller loses the admin-only pages (see updateUser) — not made here either
    if ((role === "seller" && user.isAdmin) || (role === "admin" && user.isSeller)) {
      res.status(400);
      throw new Error(`${user.name || email} is ${user.isAdmin ? "an admin" : "a seller"}. Someone can be an admin or a seller, not both — change their access on their Edit page.`);
    }
    if (role !== "delivery" && onlyTyped(user)) {
      res.status(400);
      throw new Error(UNPROVED_TEAM);
    }
    user[field] = true;
    await user.save({ validateBeforeSave: false });
  } else {
    // (a name other than "temp", so their first login doesn't ask for one — they can change it in their account)
    user = await User.create({ name: name || email.split("@")[0], email, [field]: true });
  }

  let emailed = false;
  const site = await teamAddress();
  try {
    const who = req.user?.name ? ` by ${req.user.name}` : "";
    await mailer().sendMail({
      from: fromAddress(),
      to: email,
      subject: `You've been added to IDENTEE as ${label}`,
      html: `
        <div style="font-family:Arial, sans-serif; max-width:600px; margin:auto;">
          <h2 style="color:#8A6F2E;">Welcome to the IDENTEE team</h2>
          <p>Hi ${String(user.name).replace(/[<>&]/g, "")},</p>
          <p>You've been added as <strong>${label}</strong>${who}.</p>
          <p>To log in, open <a href="${site}/login">${site}/login</a> and enter this email address
            (<strong>${email}</strong>). We'll email you a code — there's no password.</p>
          <p style="color:gray; font-size:12px;">If you weren't expecting this, you can ignore this email.</p>
        </div>`,
    });
    emailed = true;
  } catch (err) {
    console.error("[team] the welcome email wasn't sent:", err?.code || "", err?.message || err);
  }

  const done = created ? `Account made for ${email} — they're now ${label}.` : `${user.name || email} is now ${label}.`;
  res.status(created ? 201 : 200).json({
    message: `${done} ${emailed ? "We emailed them how to log in." : `The email to them didn't go out, so tell them yourself: log in at ${site}/login with ${email}.`}`,
    created,
    emailed,
    user: { _id: user._id, name: user.name, email: user.email, isAdmin: user.isAdmin, isSeller: user.isSeller, isDelivery: user.isDelivery, orderCount: 0, createdAt: user.createdAt },
  });
});

/* ---------- Test as a customer (Admin → Design Studio, 5 Nov 2026) ----------
   The shop never keeps a team login (23 Oct 2026). To try the shop as a customer, the admin website asks for a
   one-time code (2 minutes), opens the shop with it, and the shop swaps it for a login marked testMode — the shop
   then shows a "Test mode" band and every order placed is a test order (orderModel isTest). */
const TEST_VISIT_MINUTES = 2;
const testVisits = new Map(); // code -> { userId, expires }

// @route POST /api/users/test-visit   (admin or seller)  -> { code, minutes }
const startTestVisit = asyncHandler(async (req, res) => {
  const now = Date.now();
  for (const [code, v] of testVisits) if (v.expires < now) testVisits.delete(code);
  const code = crypto.randomBytes(24).toString("base64url");
  testVisits.set(code, { userId: String(req.user._id), expires: now + TEST_VISIT_MINUTES * 60 * 1000 });
  res.json({ code, minutes: TEST_VISIT_MINUTES });
});

// @route POST /api/users/test-visit/claim   { code }  -> the login (as /otp/verify gives it) + testMode: true
const claimTestVisit = asyncHandler(async (req, res) => {
  const code = String(req.body?.code || "");
  const visit = testVisits.get(code);
  if (visit) testVisits.delete(code); // one use only
  if (!visit || visit.expires < Date.now()) {
    res.status(400);
    throw new Error("This test link has expired. Go back to the admin website and press “Test as a customer” again.");
  }
  const user = await User.findById(visit.userId);
  if (!user || !(user.isAdmin || user.isSeller)) {
    res.status(403);
    throw new Error("Only a team account can use a test link.");
  }
  res.json({ ...authPayload(user), testMode: true });
});

export {
  addTeamMember,
  startTestVisit,
  claimTestVisit,
  loginOptions,
  requestLoginOtp,
  verifyLoginOtp,
  completeOtpSignup,
  googleLogin,
  linkLogin,
  saveContactPhone,
  getUserProfile,
  updateUserProfile,
  getUsers,
  deleteUser,
  getUserByID,
  updateUser,
  toggleFavorite,
  getFavorites,
  deleteProfilePicture,
  getCart,
};
