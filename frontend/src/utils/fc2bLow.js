// (14 Dec 2026) Small pure helpers for the review's low fixes (group fc2b), kept here so they can be tested
// without a browser. See frontend/tests/low-fc2b.test.mjs.
import { matchDeliverableState } from "./address.js";

// "#rrggbb" or short "#rgb" -> { r, g, b }. A short "#fff" used to come back as black. Anything that isn't a
// hex colour (like the "__premium_gold" marker) gives black.
export function hexToRgb(hex) {
  let h = String(hex || "").replace("#", "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) return { r: 0, g: 0, b: 0 };
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

// How many filled stars (0-5) a rating shows. A rating outside 0-5 used to throw ("★".repeat(-1)) and break the page.
export function starCount(value) {
  const n = Math.round(Number(value) || 0);
  return Math.max(0, Math.min(5, n));
}

// The footer's social link, only when it really is that site (or one of its sub-sites, like m.facebook.com).
// "evilinstagram.com" used to pass the Instagram check because only the end of the name was compared.
export function socialUrl(v, host) {
  const s = String(v || "").trim();
  if (!s) return null;
  const url = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(url);
    const name = u.hostname.toLowerCase().replace(/^www\./, "");
    return name === host || name.endsWith(`.${host}`) ? u.href : null;
  } catch {
    return null;
  }
}

// "Use my current location": the state to fill in, and whether we really don't deliver there. With no delivery
// states loaded (an empty list) the state found is kept as it is: it used to say "We don't deliver to <state> yet".
export function locationState(foundState, deliverableStates) {
  const found = String(foundState || "").trim();
  const list = Array.isArray(deliverableStates) ? deliverableStates : [];
  if (!list.length) return { state: found, notServed: false };
  const state = matchDeliverableState(found, list);
  return { state, notServed: !state && !!found };
}

// "Payment received, please don't pay again", kept for this browser tab so a reload can't offer Place Order again.
// Only for the account that paid, and for a few hours (after that, My Orders has the answer).
const PAID_PENDING_HOURS = 6;
export function paidPendingRecord(userId, payment, now = Date.now()) {
  return { owner: String(userId || ""), payment, at: now };
}
export function paidPendingFor(saved, userId, now = Date.now()) {
  if (!saved || typeof saved !== "object" || !userId) return null;
  if (saved.owner !== String(userId)) return null;
  if (!saved.payment?.razorpay_payment_id) return null;
  if (!(now - Number(saved.at) < PAID_PENDING_HOURS * 3600 * 1000)) return null;
  return saved.payment;
}
