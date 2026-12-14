// Turns a server-built quote (see checkoutService.buildQuote) into an Order.
// Used by COD checkout, the Razorpay verify endpoint and the Razorpay webhook.
import Customization from "../models/customizationModel.js";
import Order from "../models/orderModel.js";
import User from "../models/userModel.js";
import Offer from "../models/OfferModel.js";
import Counter from "../models/counterModel.js";
import sendEmail from "../utils/sendEmail.js";
import { takeStock, returnStock, HttpError } from "./checkoutService.js";
import { tellOrder } from "./wallSales.js";

const nextOrderNumber = async () => {
  const year = new Date().getFullYear();
  const counter = await Counter.findByIdAndUpdate(
    `order-invoice-${year}`,
    { $inc: { seq: 1 } },
    { new: true, upsert: true },
  );
  return `VF-${year}-${String(counter.seq).padStart(4, "0")}`;
};

const isDuplicateKey = (err) => err?.code === 11000;

// (14 Dec 2026) After a cart order: only the cart lines that were in the order leave the cart. The whole cart used to
// be emptied when the payment came back, so a design added in another tab while paying was silently lost. A quote
// made before this change has no cartLine ids: then the cart is emptied as before.
export const cartAfterOrder = (lines = []) => {
  const ids = lines.map((l) => l.cartLine).filter(Boolean);
  return ids.length && ids.length === lines.length
    ? { $pull: { cartItems: { _id: { $in: ids } } } }
    : { $set: { cartItems: [] } };
};

// (14 Dec 2026) Claim a coupon for this order in ONE database step: it is counted only if this customer hasn't used
// it yet (for a one-per-customer coupon) and it isn't used up (for a coupon with a total limit). It used to be checked
// when the price was worked out and counted only after the order was made, so two checkouts open at once (two tabs,
// or many customers near the limit) could all use it. Returns a function that gives the claim back (the order
// couldn't be placed); throws 409 when the coupon can't be claimed — no order is made (a paid one is refunded).
export const claimCoupon = async (code, userId) => {
  const before = await Offer.findOneAndUpdate(
    {
      code,
      $and: [
        { $or: [{ onePerCustomer: false }, { usedBy: { $ne: userId } }] },
        { $or: [{ maxUsage: { $not: { $gt: 0 } } }, { $expr: { $lt: ["$usedCount", "$maxUsage"] } }] },
      ],
    },
    { $inc: { usedCount: 1 }, $addToSet: { usedBy: userId } },
    { new: false, projection: { usedBy: 1 } },
  );
  if (!before) {
    throw new HttpError(409, `The coupon ${code} has already been used (or is used up), so this order wasn't placed. Please check out again without it`);
  }
  // given back: the count, and the customer's name only if this claim added it (a standing code keeps its history)
  const added = !(before.usedBy || []).some((id) => String(id) === String(userId));
  return () => Offer.updateOne({ _id: before._id }, { $inc: { usedCount: -1 }, ...(added ? { $pull: { usedBy: userId } } : {}) });
};

/**
 * @param {object}  args
 * @param {string}  args.userId
 * @param {object}  args.quote          result of buildQuote (or its stored copy)
 * @param {"COD"|"RAZORPAY"} args.paymentMethod
 * @param {object}  [args.payment]      verified Razorpay payment { id, orderId, status }
 * @param {boolean} [args.isTest]       a team account trying the shop: saved as a test order
 * @returns {Promise<Order>}
 * @throws HttpError(409) when stock ran out — nothing is saved in that case
 */
export const placeOrder = async ({ userId, quote, paymentMethod, payment, isTest = false }) => {
  const isOnline = paymentMethod === "RAZORPAY";

  // Online orders are idempotent per Razorpay order (verify + webhook may race).
  if (isOnline) {
    const existing = await Order.findOne({ razorpayOrderId: payment.orderId });
    if (existing) return existing;
  }

  // the coupon is claimed first, in one step; it is given back if the order can't be placed (14 Dec 2026)
  const giveCouponBack = quote.coupon?.code ? await claimCoupon(quote.coupon.code, userId) : null;
  const undoCoupon = () => giveCouponBack?.().catch((e) => console.error("[order] coupon not given back:", e.message));

  try {
    await takeStock(quote.lines);
  } catch (err) {
    await undoCoupon();
    throw err;
  }

  let order;
  try {
    order = await Order.create({
      user: userId,
      orderItems: quote.lines.map((l) => ({
        name: l.name,
        qty: l.qty,
        image: l.image,
        price: l.price,
        size: l.size,
        product: l.product || undefined,
        customization: l.customization || undefined,
      })),
      shippingAddress: quote.shippingAddress,
      paymentMethod,
      gstIncluded: quote.pricing.gstIncluded === true,
      cgstPrice: quote.pricing.cgstAmount,
      sgstPrice: quote.pricing.sgstAmount,
      igstPrice: quote.pricing.igstAmount || 0,
      taxPrice: quote.pricing.taxAmount,
      shippingPrice: quote.pricing.shippingAmount,
      totalPrice: quote.pricing.total,
      coupon: quote.coupon,
      invoiceNumber: await nextOrderNumber(),
      isTest: !!isTest,
      razorpayOrderId: isOnline ? payment.orderId : undefined,
      isPaid: isOnline,
      paidAt: isOnline ? Date.now() : undefined,
      orderStatus: isOnline ? "CONFIRMED" : "CREATED",
      paymentResult: isOnline
        ? { id: payment.id, status: payment.status, update_time: new Date().toISOString() }
        : undefined,
    });
  } catch (err) {
    await returnStock(quote.lines);
    await undoCoupon();
    if (isOnline && isDuplicateKey(err)) {
      return Order.findOne({ razorpayOrderId: payment.orderId });
    }
    throw err;
  }

  // Side effects below must never undo a placed order.
  // Lock ordered designs so the print team prints exactly what was paid for.
  const designIds = quote.lines.map((l) => l.customization).filter(Boolean);
  if (designIds.length) {
    await Customization.updateMany({ _id: { $in: designIds }, orderedAt: null }, { $set: { orderedAt: new Date() } }).catch((e) =>
      console.error("[order] design lock failed:", e.message),
    );
  }
  // a tee from the IDENTEE Wall: its maker is told (4 Dec 2026) — never in the order's way
  tellOrder(order, quote.lines, userId).catch((e) => console.error("[wall] the maker could not be told about an order:", e.message));
  // (the coupon was counted when it was claimed, before the order was made)

  if (quote.source === "cart") {
    await User.updateOne({ _id: userId }, cartAfterOrder(quote.lines)).catch((e) =>
      console.error("[order] cart clear failed:", e.message),
    );
  }

  try {
    const user = await User.findById(userId).select("email");
    const populated = await Order.findById(order._id).populate(
      "orderItems.product",
      "images brandname",
    );
    await sendEmail({ email: user?.email, status: "ORDERED", order: populated });
  } catch (e) {
    console.error("[order] confirmation email failed:", e.message);
  }

  return order;
};
