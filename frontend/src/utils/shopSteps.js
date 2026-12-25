// utils/shopSteps.js (25 Dec 2026, the owner: "add shopping steps")
//
// Tells Google Analytics the steps to an order: a tee viewed, a design started, added to cart, checkout started, order
// placed. Google's own event names, so its sales reports fill by themselves
// (developers.google.com/analytics/devguides/collection/ga4/ecommerce).
//
// The privacy page promises that Google gets no name, email, phone, address or design. So:
//  · only the fields built here are sent — never a whole cart line, order or design;
//  · a customer's own words are never sent: the name they gave a design, or a Wall tee's title, can hold a person's
//    name. Those go as "Custom oversized tee" / "Wall tee"; only the shop's own tees go with their name.
// Nothing is sent in test mode, for a test order, or where the Google tag isn't (the laptop, the admin): vite.config.js.
// A step never gets in the customer's way: whatever goes wrong here is swallowed.

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const idOf = (x) => String(x?._id || x || "");

/* ---------- which tee it is, as Google is told ---------- */
export const readyTee = (design, collection = "") => ({
  item_id: idOf(design),
  item_name: design?.name || "Shop your IDENTEE tee",
  item_category: "Shop your IDENTEE",
  ...(collection ? { item_category2: collection } : {}),
});
export const productTee = (p) => ({ item_id: idOf(p), item_name: p?.brandname || "IDENTEE tee", item_category: "Shop your IDENTEE" });
export const wallTee = (post) => ({ item_id: `wall-${post?.id || "tee"}`, item_name: "Wall tee", item_category: "Wall" });
export const customTee = (garmentType) => {
  const type = String(garmentType || "").replace(/[^a-z0-9-]/gi, "").toLowerCase();
  const words = type.replace(/-?(t-?shirt|tee)$/, "").replace(/-/g, " ").trim();
  return { item_id: `custom-${type || "tee"}`, item_name: `Custom ${words ? `${words} ` : ""}tee`, item_category: "Design Room" };
};
const shopCopy = { item_id: "shop-tee", item_name: "Shop your IDENTEE tee", item_category: "Shop your IDENTEE" };

// A shop tee is bought as the customer's own copy, whose name they can change: which tee a copy is, is noted when it is
// made (this browser only), so the cart, the checkout and the order all name it the same way.
const KEY = "identee:ga-tees:v1";
const readNotes = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    return {};
  }
};
export function noteTee(customizationId, tee) {
  try {
    const id = idOf(customizationId);
    if (!id || !tee) return;
    const others = Object.entries(readNotes()).filter(([k]) => k !== id);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...others, [id, tee]].slice(-100))));
  } catch {
    /* storage blocked: the tee goes by its general name */
  }
}
const noted = (id) => readNotes()[idOf(id)];
// a design as the server gives it ({ _id, garmentType, fromReady, fromWall })
export const designTee = (d) => noted(d) || (d?.fromWall ? wallTee({ id: idOf(d.fromWall) }) : d?.fromReady ? shopCopy : customTee(d?.garmentType));

// a line of the cart, or of a Buy now (there the design comes as its "product": BuyNowPage)
export function lineTee(it) {
  if (it?.customization) return designTee(it.customization);
  const p = it?.product;
  if (String(it?._id).startsWith("buynow-") && !p?.productdetails) return noted(p) || (p?.shopTee ? shopCopy : customTee(""));
  return productTee(p);
}
const piece = (tee, { size, qty, unit, off = 0 }) => ({
  ...tee,
  ...(size ? { item_variant: String(size) } : {}),
  price: round2(unit),
  ...(off > 0 ? { discount: round2(off) } : {}),
  quantity: Number(qty) || 1,
});
const worth = (items) => round2(items.reduce((n, i) => n + i.price * i.quantity, 0));
const body = (items) => ({ currency: "INR", value: worth(items), items: items.slice(0, 200) }); // (Google takes up to 200)

/* ---------- what each step says ---------- */
export const viewBody = (tee, price) => body([piece(tee, { qty: 1, unit: price })]);
export const cartBody = (tee, chosen, unit) => body(chosen.map((c) => piece(tee, { ...c, unit: typeof unit === "function" ? unit(c.size) : unit })));
// what "Add to cart" of a design put in: its sizes at the server's price per piece; a team order (no sizes sent): all of it
export function designCartBody(customizationId, tee, chosen, cartItems) {
  const lines = (cartItems || []).filter((c) => idOf(c.customization) === idOf(customizationId) && c.qty > 0);
  const each = (l) => (l ? l.price / l.qty : 0);
  const put = chosen?.length ? chosen : lines.map(({ size, qty }) => ({ size, qty }));
  return cartBody(tee, put, (size) => each(lines.find((l) => l.size === size) || lines[0]));
}
// lines: cart lines or Buy now items; `price` is the whole line's
export const checkoutBody = (lines) => body(lines.map((l) => piece(lineTee(l), { size: l.size, qty: l.qty, unit: l.qty ? l.price / l.qty : l.price })));
// value: what was paid for the tees, after the coupon and without delivery (Google's rule; delivery goes as "shipping").
// Prices have GST in them, as everywhere in the shop.
export function orderBody(order) {
  const lines = order.orderItems || [];
  const full = lines.reduce((n, l) => n + (l.price || 0), 0);
  const goods = round2((order.totalPrice || 0) - (order.shippingPrice || 0));
  const share = full > 0 ? goods / full : 1;
  const items = lines.map((l) => {
    const unit = l.qty ? l.price / l.qty : l.price;
    const tee = l.product ? productTee({ _id: idOf(l.product), brandname: l.name }) : noted(l.customization) || customTee("");
    return piece(tee, { size: l.size, qty: l.qty, unit: unit * share, off: unit * (1 - share) });
  });
  return {
    transaction_id: idOf(order),
    ...body(items),
    value: goods,
    shipping: round2(order.shippingPrice),
    ...(order.coupon?.code ? { coupon: order.coupon.code } : {}),
  };
}

/* ---------- sending ---------- */
const testing = () => {
  try {
    return Boolean(JSON.parse(localStorage.getItem("userInfo") || "null")?.testMode);
  } catch {
    return false;
  }
};
function send(event, make) {
  try {
    if (typeof window === "undefined" || typeof window.gtag !== "function" || testing()) return;
    window.gtag("event", event, make());
  } catch {
    /* never in the customer's way */
  }
}
export const teeViewed = (tee, price) => send("view_item", () => viewBody(tee, price));
export const designStarted = (garmentType) => send("start_design", () => ({ garment: customTee(garmentType).item_name }));
export const addedToCart = (tee, chosen, unit) => send("add_to_cart", () => cartBody(tee, chosen, unit));
export const designAddedToCart = (customizationId, tee, chosen, cartItems) => send("add_to_cart", () => designCartBody(customizationId, tee, chosen, cartItems));
export const checkoutStarted = (lines) => {
  for (const l of lines) if (l.customization) noteTee(l.customization, lineTee(l)); // (the order has only the design's id)
  send("begin_checkout", () => checkoutBody(lines));
};
export const orderPlaced = (order) => {
  if (order && !order.isTest) send("purchase", () => orderBody(order));
};
