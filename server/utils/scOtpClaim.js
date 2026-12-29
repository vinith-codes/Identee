// utils/scOtpClaim.js — one login code at a time per email / phone (14 Dec 2026, review C1).
//
// The code request used to read the challenge, check the 30-second gap and the 5-per-15-minutes cap, send the email,
// and only then save. Thirty requests sent at the same moment all passed the checks before any of them saved, so a
// victim got 30 code emails in a second (and the shop's mailbox risked being blocked), the code that worked was only
// the last one saved, and two first-time requests together ended in a 500 (the second save hit the unique index).
//
// Now the send is CLAIMED first in one conditional database step: only a request that finds the gap passed and the
// cap not reached gets it; every other one is refused before anything is sent.
import { RESEND_COOLDOWN_MS, SEND_WINDOW_MS, MAX_SENDS_PER_WINDOW } from "./otp.js";

const isDuplicate = (err) => err?.code === 11000;

/**
 * Claim the right to send a new code now.
 * @returns {Promise<{ ok: true, previousSentAt: Date|null } | { ok: false, message: string }>}
 */
export async function claimOtpSend(OtpChallenge, { identifier, channel, now = Date.now() }) {
  // 1. make sure there is a challenge to claim (two first-time requests together: one inserts, the other finds it)
  try {
    await OtpChallenge.updateOne(
      { identifier },
      { $setOnInsert: { identifier, channel, windowStart: new Date(now), sendCount: 0 } },
      { upsert: true },
    );
  } catch (err) {
    if (!isDuplicate(err)) throw err;
  }
  // 2. a window older than 15 minutes starts again (only the old window matches, so this happens once)
  await OtpChallenge.updateOne(
    { identifier, windowStart: { $lt: new Date(now - SEND_WINDOW_MS) } },
    { $set: { windowStart: new Date(now), sendCount: 0 } },
  );
  // 3. the claim: the gap has passed and the cap isn't reached — checked and recorded in the same step
  const before = await OtpChallenge.findOneAndUpdate(
    {
      identifier,
      sendCount: { $lt: MAX_SENDS_PER_WINDOW },
      $or: [{ lastSentAt: null }, { lastSentAt: { $lte: new Date(now - RESEND_COOLDOWN_MS) } }],
    },
    { $set: { lastSentAt: new Date(now), channel }, $inc: { sendCount: 1 } },
    { returnDocument: "before" },
  );
  if (before) return { ok: true, previousSentAt: before.lastSentAt || null };

  // refused: say why, from what is stored now
  const current = await OtpChallenge.findOne({ identifier });
  const sinceLast = now - (current?.lastSentAt ? new Date(current.lastSentAt).getTime() : 0);
  if (sinceLast < RESEND_COOLDOWN_MS) {
    const retryAfter = Math.max(1, Math.ceil((RESEND_COOLDOWN_MS - sinceLast) / 1000));
    return { ok: false, message: `Please wait ${retryAfter}s before requesting a new code` };
  }
  return { ok: false, message: "Too many codes requested. Please try again in 15 minutes." };
}

/** The code couldn't be sent: give the claim back, so the customer can try again at once (as before). */
export async function releaseOtpSend(OtpChallenge, { identifier, now, previousSentAt }) {
  await OtpChallenge.updateOne(
    { identifier, lastSentAt: new Date(now) },
    { $set: { lastSentAt: previousSentAt || null }, $inc: { sendCount: -1 } },
  );
}

/** The code went out: store it (only the one claimed send reaches this, so the stored code is the one emailed). */
export async function storeOtpCode(OtpChallenge, { identifier, channel, codeHash, requestId, expiresAt }) {
  // our own code, or MSG91's id for a code it made: never both, so an older code can't still be used
  const kept = requestId ? { $set: { channel, requestId, expiresAt, attempts: 0 }, $unset: { codeHash: 1 } } : { $set: { channel, codeHash, expiresAt, attempts: 0 }, $unset: { requestId: 1 } };
  await OtpChallenge.updateOne({ identifier }, kept);
}
