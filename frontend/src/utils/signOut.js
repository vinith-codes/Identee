// utils/signOut.js — signing out of the shop (14 Dec 2026).
// Sign out used to take the login out of this browser's storage but leave it in the running page (Redux), so until a
// reload the next person in the same tab was still using the previous customer's account: their favourites and cart,
// their saved addresses at checkout, and an order placed went on their account. Now the login, the Design Room's work
// and checkout's remembered address and coupon all go, and the page loads afresh, so nothing of that person stays.
import { forgetDesignRoom } from "../studio/chatStore";

export const CHECKOUT_KEY = "identee:checkout:v1"; // (components/checkout/CheckoutFlow.jsx)

export function forgetShopLogin() {
  try {
    localStorage.removeItem("userInfo");
  } catch {
    /* storage blocked: nothing saved */
  }
  try {
    sessionStorage.removeItem(CHECKOUT_KEY);
  } catch {
    /* storage blocked: nothing saved */
  }
  try {
    forgetDesignRoom(); // (13 Nov 2026) the design room and chats left in this browser go too
  } catch {
    /* (a full page load follows anyway) */
  }
}

export function signOutOfShop(to = "/") {
  forgetShopLogin();
  window.location.assign(to); // a full page load: every page and the app's memory forget the login
}
