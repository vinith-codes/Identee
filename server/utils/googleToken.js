// utils/googleToken.js — "Continue with Google" (29 Dec 2026): checks the signed ticket Google's button gives the page.
//
// The page's word is never taken: the ticket must be signed by one of Google's own keys, made for OUR client id, still
// in date, and for an address Google has checked. No Google password or access to the customer's account is involved.
import axios from "axios";
import crypto from "crypto";
import jwt from "jsonwebtoken";

const CERTS = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
let kept = { keys: [], until: 0, triedAt: 0 };

export const forgetGoogleKeys = () => (kept = { keys: [], until: 0, triedAt: 0 }); // tests

const fetchKeys = async (get) => {
  const r = await get(CERTS, { timeout: 8000 });
  const age = Number(/max-age=(\d+)/.exec(r.headers?.["cache-control"] || "")?.[1]) || 3600;
  return { keys: r.data?.keys || [], until: Date.now() + Math.min(age, 86400) * 1000, triedAt: Date.now() };
};

async function googleKey(kid, get) {
  const find = () => kept.keys.find((k) => k.kid === kid);
  // Google changes its keys now and then: an unknown one is looked up again, at most once a minute (so made-up
  // tickets can't make us call Google over and over)
  if (kept.until < Date.now() || (!find() && Date.now() - kept.triedAt > 60_000)) kept = await fetchKeys(get);
  return find();
}

/**
 * @returns {Promise<null | { googleId, email, name, sure }>} null = not a good ticket.
 * `sure`: Google itself runs the mailbox (Gmail, or a company's Google Workspace). For any other address Google only
 * checked it once, long ago perhaps — such an address may not open an account found by its email.
 */
export async function readGoogleTicket(credential, clientId, get = axios.get) {
  if (typeof credential !== "string" || credential.length > 5000 || !clientId) return null;
  const kid = jwt.decode(credential, { complete: true })?.header?.kid;
  if (!kid) return null;
  const jwk = await googleKey(kid, get); // (Google can't be reached: throws, the caller says "try again")
  if (!jwk) return null;
  let t;
  try {
    const key = crypto.createPublicKey({ key: jwk, format: "jwk" });
    t = jwt.verify(credential, key, { algorithms: ["RS256"], audience: clientId, issuer: ISSUERS });
  } catch {
    return null;
  }
  const email = String(t.email || "").trim().toLowerCase();
  const checked = t.email_verified === true || t.email_verified === "true";
  if (!t.sub || !email || !checked) return null;
  return { googleId: String(t.sub), email, name: String(t.name || "").trim().slice(0, 50), sure: email.endsWith("@gmail.com") || Boolean(t.hd) };
}
