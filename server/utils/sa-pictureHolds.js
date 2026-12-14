// utils/sa-pictureHolds.js — (14 Dec 2026) the pictures a customer is having made RIGHT NOW, held against their
// daily limit.
//
// What used to go wrong: the day's pictures were read from the database at the start of a request (usedToday), the
// picture AI then worked for 30–180 seconds, and the AiUsage row was written only at the end. A customer with 1
// picture left could send 6 requests at the same time: each one saw "1 left" and all 6 were drawn (and paid for).
// Now a request holds the pictures it may make before the AI is asked, and the hold is let go when the request has
// finished (its AiUsage row is written by then). The holds live in this process's memory — the server runs as one
// process (ecosystem.config.cjs: instances 1), as the rate limiter does.
//
// Use: wrap the route handler in withPictureHolds(...), then call holdPictures(req, ...) right after reading
// usedToday — with no `await` in between, so two requests can't both pass the check.

const held = new Map(); // user id -> pictures being made now
const RELEASES = Symbol("pictureHolds");

// the pictures this customer's other requests are making right now
export const heldFor = (user) => held.get(String(user)) || 0;

/**
 * Holds up to `want` pictures for this request (at least `need`, else none).
 * @param {object} req      the request (its handler must be wrapped in withPictureHolds)
 * @param {object} a
 * @param {*}      a.user   the customer's id
 * @param {number} a.used   today's pictures already recorded (usedToday)
 * @param {number} a.daily  the day's limit
 * @param {number} [a.want] the most pictures this request may make
 * @param {number} [a.need] the fewest it can go ahead with
 * @returns {{ held: number, left: number, busy: boolean }}  held: pictures held (0 = refuse); left: what was left
 *   before this request (counting the ones being made); busy: refused only because other requests are still making
 *   pictures (they may still fail and come back)
 */
export function holdPictures(req, { user, used, daily, want = 1, need = 1 }) {
  if (!req?.[RELEASES]) throw new Error("holdPictures: the handler is not wrapped in withPictureHolds");
  const key = String(user);
  const busyNow = heldFor(key);
  const left = daily - used - busyNow;
  const min = Math.max(1, need);
  if (left < min) return { held: 0, left, busy: daily - used >= min };
  const n = Math.max(min, Math.min(want, left));
  held.set(key, busyNow + n);
  let done = false;
  req[RELEASES].push(() => {
    if (done) return;
    done = true;
    const rest = heldFor(key) - n;
    if (rest > 0) held.set(key, rest);
    else held.delete(key);
  });
  return { held: n, left, busy: false };
}

// the words when only the customer's own pictures still being made are in the way
export const STILL_MAKING = "Your other pictures are still being made. Try again when they’re done.";

// Wraps a route handler: every hold it took is let go when it has finished, however it ended.
export const withPictureHolds = (handler) => async (req, res, next) => {
  req[RELEASES] = [];
  try {
    return await handler(req, res, next);
  } finally {
    for (const release of req[RELEASES].splice(0)) release();
  }
};
