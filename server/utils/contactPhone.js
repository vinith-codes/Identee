// utils/contactPhone.js — the mobile number a customer gives at sign-up (25 Dec 2026).
//
// The owner: "instead of changing to phone number based otp leave it as it is. Get the phone number as input after
// sign up". The login stays the email code; this number is only how the shop reaches the customer.
// It is NOT checked with a code, so it is kept apart from User.phone: that one is a login name, unique, and only ever
// holds a checked number. Two people of one family may give the same number here.
import { normalizeIdentifier } from "./otp.js";

export const PHONE_MSG = "Enter a valid 10-digit mobile number";

/** "98765 43210", "+91 98765-43210", "098765…" → "+919876543210"; anything else → "" */
export const cleanContactPhone = (raw) => {
  if (typeof raw !== "string" && typeof raw !== "number") return "";
  const parsed = normalizeIdentifier(raw);
  return parsed?.channel === "phone" ? parsed.identifier : "";
};

const yes = (v) => v === true || v === "true";

/** The "Send me offers on WhatsApp" tick, with the day it was given. Not sent = left as it is. */
export const setOffers = (user, value, now = new Date()) => {
  if (value === undefined) return;
  const on = yes(value) && Boolean(user.contactPhone || user.phone); // (no number: nothing to say yes for)
  if (on && !user.whatsappOffers) user.whatsappOffersAt = now;
  if (!on) user.whatsappOffersAt = undefined;
  user.whatsappOffers = on;
};

/** Ask this person for a number at login? Customers without one, who haven't said "Later". */
export const shouldAskPhone = (user) =>
  !(user.isAdmin || user.isSeller || user.isDelivery || user.phone || user.contactPhone || user.contactPhoneAskedAt);

/** The number on their (default) delivery address: offered in the box, saved only when they say so. */
export const suggestedPhone = (user) => {
  const list = Array.isArray(user.addresses) ? user.addresses : [];
  const addr = list.find((a) => a?.isDefault && a.phoneNumber) || list.find((a) => a?.phoneNumber);
  return cleanContactPhone(addr?.phoneNumber ?? "").slice(3);
};
