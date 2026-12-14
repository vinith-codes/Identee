// Small pure helpers for the shop pages (14 Dec 2026 review fixes), kept here so they can be tested without a browser.

// The login's "next=" page: only a page of this site, and never the login itself. A backslash is refused too —
// browsers read "/\host" as "//host", which is another site.
export const safeNextPath = (raw) => {
  const s = String(raw || "");
  if (!/^\/(?![/\\])/.test(s)) return "";
  if (s.includes("\\")) return "";
  if (s.startsWith("/login")) return "";
  return s;
};

// The price of one piece as the product page shows it: the member price when the server gave a lower one
// (the server already sets subscriptionPrice to the normal price for anyone who isn't a member).
export const shownUnitPrice = (product) => {
  const price = Number(product?.price) || 0;
  const member = Number(product?.subscriptionPrice);
  return member && member < price ? member : price;
};

// The flat studio (CustomizePage): which saved design an Order/Save click updates — the one this tab saved for the
// same garment — or null to save a new one.
export const designToUpdate = (saved, type) => (saved?.id && saved.type === type ? saved.id : null);

// The order page's payment summary, rows that add up to the grand total.
// Orders from 16 Oct 2026 (gstIncluded) have the GST inside the item prices, so the tax is shown as "includes",
// never as a row that is added. Older orders added the GST on top.
export const orderPaymentSummary = (order = {}) => {
  const n = (v) => Number(v) || 0;
  const round2 = (v) => Math.round(v * 100) / 100;
  const total = n(order.totalPrice);
  const shipping = n(order.shippingPrice);
  const discount = n(order.coupon?.discountAmount);
  const tax = n(order.igstPrice) > 0 ? n(order.igstPrice) : n(order.cgstPrice) + n(order.sgstPrice);
  const taxIncluded = !!order.gstIncluded;
  const items = round2(total - shipping + discount - (taxIncluded ? 0 : tax));
  const cod = String(order.paymentMethod || "").toUpperCase() === "COD";
  const payment = order.isPaid
    ? { label: "Paid", tone: "gold" }
    : cod
      ? { label: "Cash on delivery", tone: "neutral" }
      : { label: "Payment pending", tone: "danger" };
  return { items, taxIncluded, payment };
};
