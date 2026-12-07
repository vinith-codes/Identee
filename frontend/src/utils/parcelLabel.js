// The parcel label (8 Dec 2026): the sheet stuck on top of the box, like Flipkart's and Amazon's. The owner: "we want
// send along like the parcel's front page like flipkart amazon do … The top of the box we also want like that".
// What goes on it, worked out from an order and the shop's own details (Admin → Settings → General). The page that
// draws and prints it is pages/admin/ParcelLabelsPage.jsx.

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;

/** The label sizes: a 4×6 inch label printer (one per sticker), or A4 paper (4 a sheet, cut and taped on). */
export const LABEL_SIZES = [
  { id: "4x6", name: "Label printer (4 × 6 inch)", perPage: 1 },
  { id: "a4", name: "A4 paper (4 on a sheet)", perPage: 4 },
];
export const labelSize = (id) => LABEL_SIZES.find((s) => s.id === id) || LABEL_SIZES[0];

/** The shop's return address block, from the General settings (map of key → value). */
export function shopFrom(settings = {}, legalName = "") {
  const store = clean(settings["general.storeName"]) || "IDENTEE";
  return {
    name: legalName ? `${store} (${legalName})` : store,
    address: clean(settings["general.businessAddress"]),
    phone: clean(settings["general.phoneNumber"]),
    gstin: clean(settings["general.gstin"]),
  };
}

/**
 * Everything one order's label shows. order: as GET /api/orders/:id gives it.
 * → { orderNo, placed, invoiceNo, name, lines[], cityLine, pin, phones[], pay: { cod, words, amount }, items[], pieces,
 *     test, missing[] } — missing: what the courier needs that the order doesn't have (shown on the page before printing)
 */
export function labelFor(order) {
  const a = order?.shippingAddress || {};
  const name = clean([a.firstName, a.lastName].filter(Boolean).join(" ")) || clean(order?.user?.name);
  const lines = [clean([a.doorNo, a.street].filter(Boolean).join(", ")), a.nearestLandmark ? `Near ${clean(a.nearestLandmark).replace(/^near\s+/i, "")}` : ""].filter(Boolean);
  const cityLine = clean([a.city, a.state].filter(Boolean).join(", "));
  const pin = clean(a.pin);
  const phones = [...new Set([clean(a.phoneNumber), clean(a.secondaryPhone)].filter((p) => p && p !== "0"))];
  // cash on delivery and not paid yet: the courier collects the whole total
  const cod = order?.paymentMethod === "COD" && !order?.isPaid;
  const total = Number(order?.totalPrice) || 0;
  const items = (order?.orderItems || []).map((i) => ({ name: clean(i.name) || "Tee", size: clean(i.size), qty: Math.max(0, Number(i.qty) || 0) }));
  const missing = [];
  if (!name) missing.push("the customer's name");
  if (!lines.length) missing.push("the street address");
  if (!a.city) missing.push("the city");
  if (!/^\d{6}$/.test(pin)) missing.push("a 6-digit PIN code");
  if (!phones.length) missing.push("a phone number");
  return {
    id: String(order?._id || ""),
    orderNo: clean(order?.invoiceNumber) || String(order?._id || "").slice(-8).toUpperCase(),
    placed: order?.createdAt ? new Date(order.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "",
    invoiceNo: clean(order?.invoiceDetails?.invoiceNumber),
    name,
    lines,
    cityLine,
    pin,
    phones,
    pay: cod ? { cod: true, words: "COD", amount: `Collect ${rupees(total)}` } : { cod: false, words: "PREPAID", amount: "Do not collect cash" },
    items,
    pieces: items.reduce((n, i) => n + i.qty, 0),
    test: Boolean(order?.isTest),
    cancelled: order?.orderStatus === "CANCELLED",
    missing,
  };
}

/** The pages of labels to print: each page holds `perPage` labels, in the order picked. */
export function labelPages(labels, perPage) {
  const n = Math.max(1, perPage || 1);
  const pages = [];
  for (let i = 0; i < labels.length; i += n) pages.push(labels.slice(i, i + n));
  return pages;
}
