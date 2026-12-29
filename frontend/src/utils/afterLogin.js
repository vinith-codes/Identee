// utils/afterLogin.js (30 Dec 2026)
//
// Somebody picks sizes on a shop tee, taps "Add to cart" and is asked to log in. They came back to the tee with every
// size at 0 and nothing in the cart, and had to do it all again. What they asked for now waits in this tab during the
// login and is finished when they are back on the same tee.
const KEY = "identee-after-login";
const MINUTES = 30; // later than this it isn't what they are doing any more

/** @param want { slug, colour, why: "cart" | "buy", items: [{ size, qty }] } */
export function keepForLogin(want, now = Date.now()) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...want, at: now }));
  } catch {
    /* storage blocked: they choose again, as before */
  }
}

/** What was asked for on this tee before the login (once: it is forgotten as it is read), or null. */
export function takeAfterLogin(slug, now = Date.now()) {
  let want;
  try {
    want = JSON.parse(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
  } catch {
    return null;
  }
  if (!want || want.slug !== slug || !(now - want.at < MINUTES * 60_000) || !["cart", "buy"].includes(want.why)) return null;
  const items = (Array.isArray(want.items) ? want.items : [])
    .filter((x) => typeof x?.size === "string" && Number.isInteger(x.qty) && x.qty > 0 && x.qty <= 99)
    .map(({ size, qty }) => ({ size, qty }));
  return items.length ? { why: want.why, colour: String(want.colour || ""), items } : null;
}
