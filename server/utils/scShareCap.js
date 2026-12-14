// utils/scShareCap.js — a daily cap on "Share my tee" (14 Dec 2026, review A8 / C13).
//
// POST /api/share needs no login (a guest may share too) and every call stores a picture + a small file under
// uploads/shares that is never removed. The route only had "6 a minute per visitor", so a script on a few addresses
// could add gigabytes a day until the disk was full — and a full disk stops orders, uploads and logs.
// Now each visitor may share PER_VISITOR times a day and the whole site PER_DAY times a day (plenty for real
// customers). Only making a share is counted; opening a share link is not.
import rateLimit from "../middleware/rateLimit.js";

const DAY = 24 * 60 * 60 * 1000;
export const PER_VISITOR = 30;
export const PER_DAY = 600;

export function shareDailyCap({ perVisitor = PER_VISITOR, perDay = PER_DAY, now = () => Date.now() } = {}) {
  const perIp = rateLimit({ windowMs: DAY, max: perVisitor, message: "You've shared a lot today — please try again tomorrow." });
  let day = { start: now(), count: 0 };
  return (req, res, next) => {
    if (req.method !== "POST" || !["", "/"].includes(req.path)) return next();
    perIp(req, res, () => {
      const t = now();
      if (t - day.start >= DAY) day = { start: t, count: 0 };
      if (day.count >= perDay) {
        res.set("Retry-After", Math.ceil((day.start + DAY - t) / 1000));
        return res.status(429).json({ message: "Sharing is very busy today — please try again later." });
      }
      day.count += 1;
      next();
    });
  };
}
