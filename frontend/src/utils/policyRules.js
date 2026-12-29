// utils/policyRules.js (24 Dec 2026)
//
// The policy pages' numbers in one place (moved here from PolicyPage.jsx, unchanged), so "when will it arrive?" in the
// cart, the checkout and the order page is worked out from the very words the Shipping & Delivery page shows.
// (the Assistant's copy, server/data/siteKnowledge.js, is kept equal by server/tests/siteKnowledge.test.mjs)
export const RULES = {
  makeDays: "2–4 working days", // printing a custom order
  teamMakeDays: "5–7 working days", // team and bulk orders
  deliveryDays: "3–7 working days", // after dispatch
  reportDays: "3 days", // to report a misprint, damage or wrong item
  exchangeDays: "7 days", // size exchange of a product kept in stock (never a tee printed after the order)
  refundDays: "5–7 working days",
};
export const READY_SEND_DAYS = "1–2 working days"; // products kept in stock: until they are dispatched

const range = (words) => words.match(/\d+/g).map(Number);
const plus = (a, b) => [a[0] + b[0], a[1] + b[1]];
const road = range(RULES.deliveryDays);
// from the order to the door: [fewest, most] working days
export const ARRIVES = {
  ready: plus(range(READY_SEND_DAYS), road),
  custom: plus(range(RULES.makeDays), road),
  team: plus(range(RULES.teamMakeDays), road),
};

// what an item of the cart, or of a Buy now, is: "team" (a list of players), "ready" (a product kept in stock) or "custom"
// (24 Dec 2026, the owner's answer) a Shop your IDENTEE tee is printed only after the order, so it takes the custom time
export function itemKind(it) {
  const d = it?.customization;
  if (d && typeof d === "object") return designKind(d);
  const p = it?.product;
  if (!p) return "custom";
  if (p.team) return "team";
  if (p.shopTee || p.readyDesign || p.readyDesignSlug) return "custom";
  // (a Buy now hands over a design as a "product": only a real product is in stock)
  if (String(it._id).startsWith("buynow-")) return p.productdetails ? "ready" : "custom";
  return "ready";
}
export const designKind = (d) => (d?.players?.length ? "team" : "custom");

// a tee of Shop your IDENTEE: a finished product, or a design made from one (`fromReady`). An order of only these ships
// free — the same rule as the server's (services/checkoutService.js `shopTee`).
export const isShopTee = (it) => {
  const d = it?.customization;
  return d ? typeof d === "object" && Boolean(d.fromReady) : Boolean(it?.product);
};

// What the cart says about delivery while the server's own price isn't there: it needs an address, and a new customer has
// none yet. (30 Dec 2026) A cart of shop tees was told "₹100 … add 1 more piece for free delivery", though they ship free.
export const cartDelivery = (items, rule) => {
  if (items.length && items.every(isShopTee)) return "Free";
  if (!rule) return "Added at checkout";
  return items.reduce((n, it) => n + it.qty, 0) >= rule.freeFrom ? "Free" : `₹${rule.rate}, added at checkout`;
};

// "about 5–11 working days" for everything in one order: the slowest thing decides ("" for nothing)
export function arrivesIn(kinds) {
  const slowest = ["team", "custom", "ready"].find((k) => kinds.includes(k));
  return slowest ? `about ${ARRIVES[slowest].join("–")} working days` : "";
}
