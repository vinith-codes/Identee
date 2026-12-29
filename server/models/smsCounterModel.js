import mongoose from "mongoose";

// How many login SMS went out on one day: one row for the whole shop, one per number (utils/smsCaps.js). Each SMS
// costs money, so both are capped.
const smsCounterSchema = mongoose.Schema({
  key: { type: String, required: true, unique: true }, // "2026-12-29 all" or "2026-12-29 +919876543210"
  count: { type: Number, default: 0 },
  at: { type: Date, default: Date.now },
});
smsCounterSchema.index({ at: 1 }, { expireAfterSeconds: 3 * 24 * 3600 }); // cleared by Mongo after 3 days

export default mongoose.model("SmsCounter", smsCounterSchema);
