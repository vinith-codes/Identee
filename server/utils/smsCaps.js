// utils/smsCaps.js — the day's limit on login SMS (29 Dec 2026). Every SMS is paid for, and MSG91's own spending limit
// doesn't work with its default message, so the shop keeps count itself: per number, and for the whole shop.
// (The 30-second gap and the 5 codes in 15 minutes are in utils/scOtpClaim.js, the same as for email.)
export const PER_NUMBER_A_DAY = 10;
export const shopSmsADay = () => {
  const n = Number(process.env.SMS_DAILY_MAX);
  return Number.isInteger(n) && n > 0 ? n : 200;
};

/** the date in India, where the customers are */
export const indiaDay = (now = Date.now()) => new Date(now + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

// counts one, in a single database step; false = the limit was reached
async function take(SmsCounter, key, max, now) {
  for (let go = 0; go < 3; go += 1) {
    try {
      await SmsCounter.findOneAndUpdate({ key, count: { $lt: max } }, { $inc: { count: 1 }, $setOnInsert: { at: new Date(now) } }, { upsert: true });
      return true;
    } catch (err) {
      if (err?.code !== 11000) throw err;
      // the row is there: full, or made by another request at this very moment
      const row = await SmsCounter.findOne({ key });
      if (row && row.count >= max) return false;
    }
  }
  return false;
}
const giveBack = (SmsCounter, key) => SmsCounter.updateOne({ key, count: { $gt: 0 } }, { $inc: { count: -1 } });

/** @returns {Promise<{ ok: true, undo: () => Promise } | { ok: false, message: string }>} */
export async function claimSms(SmsCounter, phone, now = Date.now()) {
  const day = indiaDay(now);
  const mine = `${day} ${phone}`;
  const all = `${day} all`;
  if (!(await take(SmsCounter, mine, PER_NUMBER_A_DAY, now))) return { ok: false, message: "Too many codes for this number today. Please use your email instead." };
  if (!(await take(SmsCounter, all, shopSmsADay(), now))) {
    await giveBack(SmsCounter, mine);
    console.error(`[OTP] the shop's SMS limit for ${day} is reached (SMS_DAILY_MAX=${shopSmsADay()})`);
    return { ok: false, message: "Mobile login isn't available right now. Please use your email instead." };
  }
  return { ok: true, undo: () => Promise.all([giveBack(SmsCounter, mine), giveBack(SmsCounter, all)]) };
}
