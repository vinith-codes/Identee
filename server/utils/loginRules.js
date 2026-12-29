// utils/loginRules.js — who may log in how (29 Dec 2026: mobile number first, then Google or an email code).
//
//  · an admin or seller account logs in with an email code only: a stolen or re-issued SIM must not open the shop's admin
//  · an email typed at a mobile sign-up isn't checked with a code, so it is only where order emails go. Whoever proves
//    that email later is NOT let into that account (it may be a typing mistake, or somebody else's address)
//  · two logins are put on one account only when both were proved
import { suggestedPhone } from "./contactPhone.js";

const ASK_AGAIN_MS = 30 * 24 * 3600 * 1000;

export const emailOnly = (user) => Boolean(user?.isAdmin || user?.isSeller);
export const TEAM_MSG = "This is an IDENTEE team account. Team members log in with their email.";

/** this email was only typed on a mobile account, never proved */
export const onlyTyped = (user) => Boolean(user?.phone && user.isPhoneVerified && !user.isEmailVerified);

/** ask an email / Google customer to confirm a mobile number, so they can log in with it ("Later" = in 30 days) */
export const shouldConfirmPhone = (user, now = Date.now()) =>
  !(user.phone || user.isAdmin || user.isSeller || user.isDelivery || (user.phoneAskedAt && now - new Date(user.phoneAskedAt).getTime() < ASK_AGAIN_MS));

/** the number to put in the box: the one they gave, else the one on their address */
export const numberToConfirm = (user) => String(user.contactPhone || "").slice(3) || suggestedPhone(user);
