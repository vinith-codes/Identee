// utils/scChatExpiryPlan.js — what scripts/updateChatExpiry.js must do with the saved chats' expiry index
// (14 Dec 2026, review C15; kept apart so it can be tested without a database).
//
//   want  the expiry the model asks for, in seconds (0 = chats kept for good)
//   index the "updatedAt_1" index on the database, or null when there is none
// → "right" | "change" (new time) | "remake" (plain index → drop + add with the expiry) | "add" | "remove"
//
// The script used to answer "already right" when the index was there WITHOUT an expiry, so old chats were never
// removed while it reported that all was well. That case is now "remake".
export function chatExpiryAction(want, index) {
  const has = index?.expireAfterSeconds;
  if (want) {
    if (!index) return "add";
    if (has == null) return "remake";
    return has === want ? "right" : "change";
  }
  return index && has != null ? "remove" : "right";
}
