// data/siteKnowledge.js — what the Assistant knows about the IDENTEE website (8 Dec 2026)
//
// The owner: "the assistant should answer all the chats related to our website". Before this the Assistant knew the
// tee on screen and the prices, and sent every other question to a policy page. This is the website in plain words —
// the policies (the SAME numbers as the policy pages, frontend/src/pages/PolicyPage.jsx RULES; a test keeps them equal),
// how each part of the site works, and the live switches and contact details from Admin → Settings → General.
//
// siteGuide(live) → one text block for the Assistant's prompt.
import Setting from "../models/settingModel.js";
import { phoneLoginEnabled } from "../services/otpSender.js";

// the same as PolicyPage.jsx RULES (tests/siteKnowledge.test.mjs reads that file and compares)
export const POLICY_RULES = {
  makeDays: "2–4 working days",
  teamMakeDays: "5–7 working days",
  deliveryDays: "3–7 working days",
  reportDays: "3 days",
  exchangeDays: "7 days",
  refundDays: "5–7 working days",
};

const R = POLICY_RULES;

const POLICIES = [
  // Refunds & Cancellations (/refund-policy)
  `CANCELLING (/refund-policy): a custom (design-your-own) order or a tee from Shop your IDENTEE can be cancelled for a full refund until printing starts — usually within 24 hours of ordering; once printing has started it can't be cancelled. Products kept in stock: any time before dispatch. On the site (My orders → the order, or the "orders" step in this chat): while the order is placed or confirmed and not yet sent for printing, Cancel works straight away; once it is packed or sent for printing, only "Ask to cancel" — the shop decides and replies by email; out for delivery or delivered: no cancelling. A paid online order is refunded automatically through Razorpay (it usually shows in ${R.refundDays}), and a coupon used is given back.`,
  `SOMETHING WRONG (misprinted, damaged, wrong size sent, wrong item): we reprint or refund at no cost. Tell us within ${R.reportDays} of delivery with the order number and clear photos (and of the package if it came damaged); keep the item unused and unwashed until we reply; if we need it back we arrange the pickup or pay the postage.`,
  `PRINTED FOR THE CUSTOMER (own designs AND tees from Shop your IDENTEE): no size exchange, and we can't take them back for: a change of mind or a wrong size ordered (check the size chart first), a spelling mistake / picture / placement that was in the design the customer approved, a low-quality uploaded picture that prints soft (the design room warns when a picture may print blurry), colours slightly different from the screen.`,
  `PRODUCTS KEPT IN STOCK (not Shop your IDENTEE tees): exchanged for another size within ${R.exchangeDays} of delivery if unused, unwashed, with tags — contact us first; exchanged, not refunded; courier cost paid by the customer unless it was our mistake.`,
  `REFUNDS: online payments go back to the same card / UPI / account within ${R.refundDays} after we approve (the bank may take a little longer to show it); cash on delivery orders are refunded by bank transfer or UPI to details the customer gives us; delivery charges are refunded when the mistake was ours.`,
  // Shipping & Delivery (/shipping-policy)
  `DELIVERY (/shipping-policy): all over India only (no international shipping yet; the checkout says if a state can't be served). Printing a custom order: ${R.makeDays} after it is confirmed; team and bulk orders: usually ${R.teamMakeDays}; products kept in stock dispatched in 1–2 working days; then the courier takes ${R.deliveryDays}. Working days are Monday to Saturday without public holidays; all estimates. For a date, use facts.delivery (already worked out).`,
  `TRACKING: order numbers look like VF-2026-0123. My orders (/orders) shows each order's status (placed, confirmed, packed, out for delivery, delivered, cancelled); when it is dispatched we share the courier details to track the parcel. The address can't be changed after dispatch — check address, PIN code and phone. If the courier can't deliver, the parcel comes back to us and can be sent again (the extra delivery charge may apply). A parcel that arrives open or damaged: photos + contact us within ${R.reportDays}.`,
  // Terms (/terms) and Privacy (/privacy-policy)
  `PAYMENT (/terms): prices in rupees, GST included; delivery charges shown at checkout before paying. Pay online through Razorpay (cards, UPI, net banking, wallets) or cash on delivery where offered. We never see or store card or bank details. Cart and checkout need sign-in. One coupon code at checkout (facts.offer has the current one). An order is confirmed by our confirmation email. Prices include GST; a GST invoice is emailed by our team — ask us if you need one. Custom items are made only for you: check design, size and quantity before paying. If a price was clearly wrong by mistake, we tell you before printing and you can cancel for a full refund.`,
  `YOUR DESIGNS (/terms): you may print your own text, pictures and logos if you own them or have permission, and they aren't offensive or unlawful; we may refuse such an order and refund it. The screen is a preview — printed colours can differ slightly. AI pictures can have small mistakes (check spelling before ordering).`,
  `ACCOUNT AND PRIVACY (/privacy-policy): %LOGIN% The Account page has the profile, saved addresses and orders.`,
  `PRIVACY: we keep name, email, phone, address, orders and your designs; we never sell them. Emails are only about the account and orders; offers on WhatsApp only if the customer ticked “Send me offers on WhatsApp” (untick it in Account). %NUMBER% To get a copy, correct it, or delete the account and designs, write to us (reply within 30 days). Under 18: order with a parent's help.`,
];

const SITE = [
  `DESIGN ROOM (Create → /customizable, then a garment; no sign-in needed to design): pick the tee colour and size, then add text, upload a picture or logo (background removal is free), pick from the free art library, or ask this Assistant; turn the 3D tee to see every side; Review → add to cart. Unfinished designs are kept in the browser; "Save" keeps one in My designs (/my-designs: open, duplicate, delete; an ordered design is locked — opening it edits a copy). Every print area shows its real size in cm for the chosen size. Garments marked "coming soon" can't be designed yet.`,
  `THE ASSISTANT (this chat): needs sign-in. It makes concept sheets (3 designs to pick from), draws pictures, edits the tee, writes slogans, finds your size from height and weight, shows your orders, emails you your design, makes a group link. Making pictures costs nothing; they count towards a daily number (picturesLeft in the facts; redraws after a fault are free) that comes back tomorrow. PRICE: an AI-made or uploaded picture printed on a tee adds pictureAddOn once per tee; words-only prints and free art-library pictures keep the base price. "Ask the IDENTEE team" sends the design to our own designers, who finish it and get in touch.`,
  `TEAM AND GROUP ORDERS: Team orders (/team-orders) — one design with each person's own name, number and size (paste a list like "Arun 7 L, Priya 10 M"); the same price per tee as a single order (no bulk discount); team dates are longer (see DELIVERY); for a big order the page has WhatsApp / call links. A group link (made in this chat) lets friends — no account needed — vote for a design and fill in their name, size and number themselves.`,
  `SIZES: every garment has its own size chart (in the design room). The Assistant's size finder uses height and weight; when in doubt, measure a tee you like and compare with the chart. facts.fit "oversized" = cut loose with dropped shoulders on purpose (one size down for a closer fit). facts.fabric / facts.about = the garment as we sell it — quote them; if they're missing, don't invent a GSM or fabric: say you'll check and point to Contact us.`,
  `PRINTING: DTF (direct-to-film) — the design is printed on a film and heat-pressed onto the tee: full colour, fine detail, works on dark and light tees, soft and flexible. General care: wash inside out in cold water, don't iron on the print, dry in the shade.`,
  `NOT OFFERED — never promise these: shipping outside India, bulk / quantity discounts, gift wrapping, a GST invoice download for customers (our team emails it), money or commission for designers on the Wall, phone-number or Google sign-in, a courier tracking link inside the site.`,
];

const switches = (live) =>
  [
    live.shopOpen
      ? `SHOP YOUR IDENTEE (ready-made designs) is OPEN: customers can buy ready designs, or open one in the design room to change it; an order with only Shop tees ships free. Shop tees are printed when ordered (made to order), so give the custom-order printing time from DELIVERY, not the 1–2 days of stocked products. A Shop tee can't be exchanged for another size: say so plainly and point to the size chart before ordering; a misprinted, damaged or wrong item is still reprinted or refunded (SOMETHING WRONG).`
      : `SHOP YOUR IDENTEE (ready-made designs) is NOT open yet ("Coming soon") — never send customers there; they can design their own in the meantime.`,
    live.wallOpen
      ? `THE WALL (/wall) is OPEN: a board of tee designs posted by customers — browse (no sign-in), like, save to boards, follow makers, order a tee as it is. Anyone signed in can post their own tees from My Wall (/wall/me): the design must be their own, our team checks each post before it shows, and when someone orders it the maker sends the 4K print file within 2 days. The buyer's name is never shared with the maker.`
      : `THE WALL is NOT open to customers yet — don't send them there.`,
  ].join(" ");

const contacts = (live) => {
  const parts = [
    live.email && `email ${live.email}`,
    live.phone && `phone ${live.phone}`,
    live.whatsapp && `WhatsApp ${live.whatsapp} (the green chat button on the site)`,
  ].filter(Boolean);
  return `CONTACT US (/contact-us): ${parts.length ? parts.join(", ") : "the Contact us page"}.`;
};

// (29 Dec 2026) the logins that are switched on now (userControler.js loginOptions); the text above has a place for them
const loginText = ({ phoneLogin, googleLogin }) => {
  const email = "a 6-digit code sent to your email (it works for 10 minutes and can be sent again after 30 seconds; check spam if it doesn't come)";
  if (!phoneLogin && !googleLogin)
    return {
      how: `sign in with ${email} — no password, no Google sign-in; a new customer then types their name.`,
      number: "The mobile number asked at sign-up is for delivery updates and help; login stays the email code.",
    };
  const ways = [
    phoneLogin && "a 6-digit code sent by SMS to your Indian mobile number (the main way; it works for 10 minutes, a new one after 30 seconds)",
    googleLogin && "Continue with Google",
    email,
  ].filter(Boolean);
  return {
    how: `sign in with ${ways.join(", or ")} — no password. A new customer then types their name${phoneLogin ? " (and an email, for order emails)" : ""}.${phoneLogin ? " Someone who already has an account with their email logs in with that email once and confirms their mobile number: after that both open the same account." : ""}`,
    number: phoneLogin ? "The mobile number is for logging in, delivery updates and help." : "The mobile number asked at sign-up is for delivery updates and help.",
  };
};

/** The website guide for the Assistant's prompt. live: { shopOpen, wallOpen, email, phone, whatsapp, phoneLogin, googleLogin } */
export function siteGuide(live = {}) {
  const login = loginText(live);
  const policies = POLICIES.map((t) => t.replace("%LOGIN%", login.how).replace("%NUMBER%", login.number));
  return ["Website guide — answer questions about IDENTEE from this, in your own words (mention the page when it helps):", ...policies, ...SITE, switches(live), contacts(live)].join("\n");
}

const LIVE_KEYS = ["general.shopOpen", "general.wallOpen", "general.storeEmail", "general.phoneNumber", "general.whatsappNumber"];
let cached = null;
let cachedAt = 0;
/** The live switches and contact details (Admin → Settings → General), read at most once a minute. */
export async function liveSite() {
  if (cached && Date.now() - cachedAt < 60_000) return cached;
  const rows = await Setting.find({ key: { $in: LIVE_KEYS } })
    .select("key value")
    .lean()
    .catch(() => []);
  const v = (k) => rows.find((r) => r.key === k)?.value;
  const str = (x) => (typeof x === "string" ? x.trim().slice(0, 80) : "");
  cached = { shopOpen: v("general.shopOpen") === true, wallOpen: v("general.wallOpen") === true, email: str(v("general.storeEmail")), phone: str(v("general.phoneNumber")), whatsapp: str(v("general.whatsappNumber")), phoneLogin: phoneLoginEnabled(), googleLogin: Boolean(String(process.env.GOOGLE_CLIENT_ID || "").trim()) };
  cachedAt = Date.now();
  return cached;
}
