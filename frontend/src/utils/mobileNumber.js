// utils/mobileNumber.js — the customer's mobile number (25 Dec 2026): asked at sign-up, filled in at checkout, changed in
// Account, shown to the team in Admin → Customers. The server's copy of the rule is server/utils/contactPhone.js.
export const MOBILE_RX = /^[6-9]\d{9}$/;
export const MOBILE_MSG = "Enter a valid 10-digit mobile number";

/** What stays in the box while typing, pasting or autofilling: "+91 98765-43210" and "098765 43210" → "9876543210".
 *  (Up to 12 digits are kept, so a number typed with its 91 in front comes out right at the last digit.) */
export const typedMobile = (raw) => {
  const text = String(raw ?? "");
  let d = text.replace(/\D/g, "").replace(/^0+/, "");
  if ((text.trim().startsWith("+91") || d.length >= 12) && d.startsWith("91") && d.length > 10) d = d.slice(2);
  return d.slice(0, 12);
};

export const isMobile = (v) => MOBILE_RX.test(String(v ?? ""));

/** "+919876543210" (as saved) → "9876543210" for a box; anything else → "" */
export const mobileForBox = (saved) => {
  const d = typedMobile(saved);
  return isMobile(d) ? d : "";
};

/** "+919876543210" → "+91 98765 43210" to read */
export const showMobile = (saved) => {
  const d = mobileForBox(saved);
  return d ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : "";
};

/** opens a WhatsApp chat with this number (the team presses it) */
export const whatsappLink = (saved) => {
  const d = mobileForBox(saved);
  return d ? `https://wa.me/91${d}` : "";
};

/** The number to reach a customer on, for the team: the one they gave, else their login number, else the one on their
 *  delivery address. */
export const customerPhone = (user) => {
  const own = mobileForBox(user?.contactPhone) || mobileForBox(user?.phone);
  if (own) return { number: own, from: "account" };
  const list = Array.isArray(user?.addresses) ? user.addresses : [];
  const addr = list.find((a) => a?.isDefault && mobileForBox(a.phoneNumber)) || list.find((a) => mobileForBox(a?.phoneNumber));
  return addr ? { number: mobileForBox(addr.phoneNumber), from: "address" } : { number: "", from: "" };
};
