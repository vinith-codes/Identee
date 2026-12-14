import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import User from "../models/userModel.js";
import Order, { LIVE_ORDERS } from "../models/orderModel.js";
import BillingInvoice from "../models/billingInvoiceModel.js";
import PendingCheckout from "../models/pendingCheckoutModel.js";
import sendEmail from "../utils/sendEmail.js";
import Razorpay from "razorpay";
import crypto from "crypto";
import Counter from "../models/counterModel.js";
import DeletedOrder from "../models/deletedOrderModel.js";
import { generateInvoicePdfBuffer } from "../utils/generateInvoicePdf.js";
import {
  buildQuote,
  assertInStock,
  returnStock,
} from "../services/checkoutService.js";
import { placeOrder } from "../services/orderPlacement.js";
import { designFingerprints, designsChanged } from "../utils/designFingerprint.js";
import { cancelOrder, requestCancel, decideCancelRequest, customerCancelMode, forCustomer, refundUpdate, refundOf, tellShopCheckoutRefundFailed } from "../services/orderCancel.js";
import { EARNED, liveInvoice } from "../utils/sbOrderMoney.js";

/*
 * CHECKOUT FLOW (all prices are computed on the server — see checkoutService)
 *   POST /api/orders/quote            price preview, no side effects
 *   POST /api/orders                  Cash on Delivery -> order created
 *   POST /api/orders/razorpay         online: stores a PendingCheckout + Razorpay order
 *   POST /api/orders/razorpay/verify  online: verifies payment with Razorpay -> order created
 *   POST /api/orders/razorpay/webhook safety net if the browser closes after paying
 * Request body for all of them:
 *   { shippingAddress, couponCode,
 *     buyNow?: { productId, items: [{ size, qty }] } | { customizationId, qty, size } }
 *   (no buyNow = the user's cart)
 */

const isAdminUser = (user) => !!user?.isAdmin;
// a team account shopping (Admin → Design Studio → Test as a customer): its orders are test orders
const isTester = (user) => !!(user?.isAdmin || user?.isSeller);
const sameId = (a, b) => !!a && !!b && a.toString() === b.toString();

// (14 Dec 2026) Every change of an order's status or payment, other than the admin's status menu, forgets the menu's
// "Undo". Assign to a delivery person, Mark paid, Mark delivered and the delivery person's steps used to leave it,
// so Undo (within 15 minutes) could jump back to an old status — e.g. a cash-on-delivery order back to CONFIRMED
// but still marked paid.
const dropStatusUndo = (order) => {
  order.statusUndo = undefined;
};
// a filter value from the address bar must be plain text: "?status[$ne]=x" used to arrive as a Mongo operator
const plainQuery = (v) => (typeof v === "string" ? v : undefined);

// @desc   Price preview for checkout
// @route  POST /api/orders/quote
// @access Private
const getCheckoutQuote = asyncHandler(async (req, res) => {
  const quote = await buildQuote(req.user, req.body);
  res.json({
    lines: quote.lines,
    priceBreakdown: quote.pricing,
    coupon: quote.coupon,
  });
});

// @desc   Place a Cash on Delivery order
// @route  POST /api/orders
// @access Private
const addorderitems = asyncHandler(async (req, res) => {
  if (req.body.paymentMethod !== "COD") {
    res.status(400);
    throw new Error("Online payments are completed through Razorpay checkout");
  }
  const quote = await buildQuote(req.user, req.body);
  const order = await placeOrder({
    userId: req.user._id,
    quote,
    paymentMethod: "COD",
    isTest: isTester(req.user),
  });
  res.status(201).json(order);
});

// @desc get order by id
// @route GET /api/orders/:id
// @access Private
const getOrderById = asyncHandler(async (req, res) => {
  // (14 Dec 2026) a malformed id used to crash the lookup (a 500 and an error in the log) instead of "not found"
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404);
    throw new Error("Order Not found");
  }
  const order = await Order.findById(req.params.id)
    .populate("user", "name email")
    .populate({
      path: "orderItems.product",
      select: "productType comboName productdetails images",
    });
  // Same 404 for "missing" and "not yours" so order ids can't be probed.
  const allowed =
    order &&
    (sameId(order.user?._id, req.user._id) ||
      isAdminUser(req.user) ||
      sameId(order.deliveryPerson, req.user._id));
  if (!allowed) {
    res.status(404);
    throw new Error("Order Not found");
  }
  // the customer sees no print-file links (the print team's), and gets the cancel button's state
  res.json(isAdminUser(req.user) ? order : forCustomer(order));
});

// @desc update order to paid
// @route update /api/orders/:id/pay
// @access Private
const updateOrderToPaid = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);

  if (!order) {
    res.status(404);
    throw new Error("Order Not found");
  }
  if (order.isPaid) {
    return res.json(order);
  }
  if (order.orderStatus === "CANCELLED") {
    res.status(400);
    throw new Error("Order is cancelled");
  }

  order.isPaid = true;
  order.paidAt = Date.now();
  order.paymentResult = {
    id: req.body.id || "MANUAL",
    status: req.body.status || "MARKED_PAID_BY_ADMIN",
    update_time: new Date().toISOString(),
  };
  if (order.orderStatus === "CREATED") order.orderStatus = "CONFIRMED";
  // (14 Dec 2026) the last status change can no longer be undone once the order is marked paid: Undo used to put the
  // status back but leave the order paid (see dropStatusUndo)
  dropStatusUndo(order);

  res.json(await order.save());
});

// @desc update order to delivered
// @route update /api/orders/:id/deliver
// @access Private
const updateOrderToDelivered = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error("Order Not found");
  }
  if (!canMoveTo(order.orderStatus, "DELIVERED")) {
    res.status(400);
    throw new Error(`Can't mark a ${order.orderStatus} order as delivered`);
  }
  order.orderStatus = "DELIVERED";
  order.deliveredAt = Date.now();
  if (order.paymentMethod === "COD" && !order.isPaid) {
    order.isPaid = true;
    order.paidAt = Date.now();
  }
  dropStatusUndo(order); // (14 Dec 2026) see dropStatusUndo
  res.json(await order.save());
});

// @desc get logged in user orders
// @route GET /api/orders/myorders
// @access Private
const GetMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.user._id }).populate({
    path: "orderItems.product",
    select: "images brandname rating",
  });
  res.json(orders.map(forCustomer));
});

// @desc get orders
// @route GET /api/admin/orders
// @access Private/admin
const GetOrders = asyncHandler(async (req, res) => {
  const status = plainQuery(req.query.status); // (14 Dec 2026) plain text only, see plainQuery

  // real orders, or (?test=1) the test orders placed by the team
  let filter = req.query.test === "1" ? { isTest: true } : { ...LIVE_ORDERS };
  if (status && status !== "all") {
    filter.orderStatus = status;
  }

  const orders = await Order.find(filter).populate("user", "id name").populate({
    path: "orderItems.product",
    select: "brandname images",
  });

  res.json(orders);
});

// @desc Get orders for delivery person
// @route GET /api/orders/delivery
// @access Private Delivery
const getOrdersForDeliveryPerson = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    deliveryPerson: req.user._id,
    orderStatus: "OUT_FOR_DELIVERY",
  }).populate("user", "name email");
  res.json(orders);
});

// @desc Accept order
// @route PUT /api/orders/delivery/accept/:id
// @access Private Delivery
const acceptOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate("user", "email")
    .populate("orderItems.product", "images brandname");

  if (
    order &&
    order.orderStatus === "PACKED" &&
    sameId(order.deliveryPerson, req.user._id)
  ) {
    order.orderStatus = "OUT_FOR_DELIVERY";
    dropStatusUndo(order); // (14 Dec 2026)
    await order.save();

    await sendEmail({
      email: order.user.email,
      status: "OUT_FOR_DELIVERY",
      order,
    });

    res.json({ message: "Order accepted" });
  } else {
    res.status(400);
    throw new Error("Order cannot be accepted");
  }
});

// @desc Reject order
// @route PUT /api/orders/delivery/reject/:id
// @access Private Delivery
const rejectOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (
    order &&
    order.orderStatus === "PACKED" &&
    sameId(order.deliveryPerson, req.user._id)
  ) {
    order.deliveryPerson = null;
    await order.save();
    res.json({ message: "Order rejected" });
  } else {
    res.status(400);
    throw new Error("Order cannot be rejected");
  }
});

// @desc Mark order as completed
// @route PUT /api/orders/delivery/complete/:id
// @access Private Delivery
const markOrderAsCompleted = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate("user", "email")
    .populate("orderItems.product", "images brandname");

  if (
    order &&
    order.orderStatus === "OUT_FOR_DELIVERY" &&
    sameId(order.deliveryPerson, req.user._id)
  ) {
    order.orderStatus = "DELIVERED";
    order.deliveredAt = Date.now();

    if (order.paymentMethod === "COD") {
      order.isPaid = true;
      order.paidAt = Date.now();
    }
    dropStatusUndo(order); // (14 Dec 2026)

    await order.save();

    await sendEmail({
      email: order.user.email,
      status: "DELIVERED",
      order,
    });

    res.json({ message: "Order marked as completed" });
  } else {
    res.status(400);
    throw new Error("Order cannot be marked as completed");
  }
});

// @desc Mark order as returned
// @route PUT /api/orders/delivery/return/:id
// @access Private Delivery
const markOrderAsReturned = asyncHandler(async (req, res) => {
  const { returnReason } = req.body;
  const order = await Order.findById(req.params.id);
  if (
    order &&
    order.orderStatus === "DELIVERED" &&
    sameId(order.deliveryPerson, req.user._id)
  ) {
    order.orderStatus = "RETURN_APPROVED";
    // (14 Dec 2026) returnReason is now in the order's schema — it used to be dropped silently on save
    order.returnReason = typeof returnReason === "string" ? returnReason.slice(0, 500) : "";
    dropStatusUndo(order); // (14 Dec 2026)
    await order.save();
    res.json({ message: "Order marked as returned" });
  } else {
    res.status(400);
    throw new Error("Order cannot be marked as returned");
  }
});

// @desc get undelivered orders in admin
// @route GET /api/orders/undelivered
// @access Private Admin
const getUndeliveredOrders = asyncHandler(async (req, res) => {
  try {
    const orders = await Order.find({
      orderStatus: { $ne: "DELIVERED" },
      ...LIVE_ORDERS,
    })
      .populate("user", "name email")
      .populate("orderItems.product", "brandname images price");

    res.json(orders);
  } catch (error) {
    console.error("❌ Error inside getUndeliveredOrders:", error.message);
    res.status(500).json({ message: error.message });
  }
});

// @desc Assign order to delivery person
// @route PUT /api/orders/:id/assign
// @access Private Admin
const assignOrderToDeliveryPerson = asyncHandler(async (req, res) => {
  const { deliveryPersonId } = req.body;
  const order = await Order.findById(req.params.id)
    .populate("user", "name email profilePicture")
    .populate("deliveryPerson", "name profilePicture")
    .populate("orderItems.product", "name image");
  if (order) {
    if (!["CREATED", "CONFIRMED", "PACKED"].includes(order.orderStatus)) {
      res.status(400);
      throw new Error(`Can't assign an order that is ${order.orderStatus}`);
    }
    const deliveryUser = mongoose.isValidObjectId(deliveryPersonId)
      ? await User.findById(deliveryPersonId).select("isDelivery")
      : null;
    if (!deliveryUser?.isDelivery) {
      res.status(400);
      throw new Error("Selected user is not a delivery person");
    }
    order.deliveryPerson = deliveryPersonId;
    order.orderStatus = "PACKED";
    dropStatusUndo(order); // (14 Dec 2026)
    await order.save();
    res.json({ message: "Order assigned to delivery person" });
  } else {
    res.status(404);
    throw new Error("Order not found");
  }
});

// @desc    Generate (or fetch existing) formal invoice for an order.
// Idempotent — if order.invoiceDetails already exists, it's returned as-is
// instead of minting a new invoice number. This is what powers the admin
// "Generate Invoice" button and the Invoices module: clicking it again
// never creates a duplicate.
// @route   GET /api/orders/admin/order/:id/invoice
// @access  Private/Admin
const generateInvoice = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate("user", "name email")
    .populate(
      "orderItems.product",
      "hsnCode brandname oldPrice discount productdetails",
    );

  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }

  // ✅ Already generated — return it, never duplicate.
  // (14 Dec 2026) with today's Paid/Unpaid/Refunded laid over it (utils/sbOrderMoney.js) — it used to stay as it was
  // when the invoice was made, so a cash-on-delivery invoice said UNPAID after delivery.
  if (order.invoiceDetails) {
    return res.json(liveInvoice(order));
  }
  // ?existing=1: only look — the admin's invoice page asks before an invoice number is assigned
  if (req.query.existing) {
    res.status(404);
    throw new Error("No invoice has been made for this order yet");
  }

  // (14 Dec 2026) Only ONE request may make this order's invoice. Two "Generate" clicks at the same moment (two tabs
  // or two admins) used to both pass the check above and each take an IDT number; the second save overwrote the
  // first, so one number was used up and never issued — a gap in the GST invoice series. Now the order is claimed in
  // one database step before a number is taken; a claim older than a minute (a crash) may be taken over.
  const claimed = await Order.findOneAndUpdate(
    {
      _id: order._id,
      invoiceDetails: null,
      $or: [{ invoiceClaimedAt: null }, { invoiceClaimedAt: { $lt: new Date(Date.now() - INVOICE_CLAIM_MS) } }],
    },
    { $set: { invoiceClaimedAt: new Date() } },
    { new: true, projection: { _id: 1 } },
  );
  if (!claimed) {
    // the other request is making it: wait a moment for it (a page opened twice gets the same invoice, not an error)
    for (let i = 0; i < INVOICE_WAIT_TRIES; i += 1) {
      const now = await Order.findById(order._id);
      if (now?.invoiceDetails) return res.json(liveInvoice(now));
      if (i < INVOICE_WAIT_TRIES - 1) await new Promise((r) => setTimeout(r, invoiceWait.ms));
    }
    res.status(409);
    throw new Error("This invoice is being made right now. Please wait a moment and try again.");
  }
  try {
    return res.json(await makeInvoice(order));
  } catch (err) {
    await Order.updateOne({ _id: order._id }, { $unset: { invoiceClaimedAt: 1 } }).catch(() => {});
    throw err;
  }
});

const INVOICE_CLAIM_MS = 60_000;
const INVOICE_WAIT_TRIES = 6;
export const invoiceWait = { ms: 500 }; // (tests shorten it)

// the invoice for an order this request has claimed (generateInvoice above): takes the next IDT number and saves it
const makeInvoice = async (order) => {
  // Separate numbering series (IDT-YYYY-NNNNNN) from order.invoiceNumber
  // (VF-YYYY-NNNN), which is already assigned automatically at order
  // creation time and used elsewhere in the admin (e.g. the Shipping
  // page's "Order" column). This is the formal, customer-facing invoice
  // number, minted only once — here — the first time an invoice is
  // actually generated for this order.
  const year = new Date().getFullYear();
  const counter = await Counter.findByIdAndUpdate(
    `invoice-${year}`,
    { $inc: { seq: 1 } },
    { new: true, upsert: true },
  );
  const invoiceNumber = `IDT-${year}-${String(counter.seq).padStart(6, "0")}`;

  const orderItems = order.orderItems.map((item) => {
    const product = item.product;
    const unitPrice =
      item.qty > 0
        ? Math.round((item.price / item.qty) * 100) / 100
        : item.price;
    const mrp = product?.oldPrice > 0 ? product.oldPrice : unitPrice;
    const discountAmount = Math.max((mrp - unitPrice) * item.qty, 0);

    return {
      name: item.name,
      image: item.image,
      size: item.size,
      color: product?.productdetails?.color || "",
      variant: product?.productdetails?.type || "",
      hsnCode: product?.hsnCode || "6109",
      qty: item.qty,
      unitPrice,
      mrp,
      discountAmount: Math.round(discountAmount * 100) / 100,
      lineTotal: item.price,
    };
  });

  const shipping = order.shippingAddress || {};
  const customerName =
    order.user?.name ||
    [shipping.firstName, shipping.lastName].filter(Boolean).join(" ") ||
    "N/A";

  const invoiceDetails = {
    invoiceNumber,
    invoiceDate: new Date(),
    orderId: order._id,
    orderNumber:
      order.invoiceNumber || order._id.toString().slice(-8).toUpperCase(),
    customer: {
      name: customerName,
      email: order.user?.email || shipping.email || "N/A",
      phone: shipping.phoneNumber || shipping.secondaryPhone || "N/A",
    },
    // This system captures a single delivery address per order — billing
    // and shipping are the same until a separate billing-address field
    // exists, so both sections of the invoice reuse it.
    billingAddress: shipping,
    shippingAddress: shipping,
    orderItems,
    pricing: {
      // gstIncluded: the CGST/SGST are part of the prices, not added on top (orders from 16 Oct 2026)
      gstIncluded: order.gstIncluded === true,
      subtotal: order.orderItems.reduce((sum, i) => sum + i.price, 0),
      cgstPrice: order.cgstPrice,
      sgstPrice: order.sgstPrice,
      igstPrice: order.igstPrice || 0, // another state than the business's: the whole GST is IGST
      taxPrice: order.taxPrice,
      shippingPrice: order.shippingPrice,
      discountAmount: order.coupon?.discountAmount || 0,
      totalPrice: order.totalPrice,
    },
    coupon: order.coupon || null,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.isPaid ? "Paid" : "Unpaid",
    orderStatus: order.orderStatus,
    createdAt: order.createdAt,
  };

  // saved only while the order still has no invoice; the claim is let go in the same step (14 Dec 2026)
  await Order.updateOne(
    { _id: order._id, invoiceDetails: null },
    { $set: { invoiceDetails }, $unset: { invoiceClaimedAt: 1 } },
  );
  return invoiceDetails;
};

// @desc    List every order that has a generated invoice — powers the
// admin "Invoices" list page.
// @route   GET /api/orders/admin/invoices
// @access  Private/Admin
const getAllInvoices = asyncHandler(async (req, res) => {
  const orders = await Order.find({ invoiceDetails: { $ne: null }, ...LIVE_ORDERS })
    .select(
      "invoiceDetails invoiceNumber totalPrice isPaid orderStatus createdAt user",
    )
    .populate("user", "name email")
    .sort({ createdAt: -1 });

  const invoices = orders.map((o) => ({
    orderId: o._id,
    invoiceNumber: o.invoiceDetails?.invoiceNumber,
    invoiceDate: o.invoiceDetails?.invoiceDate,
    customerName: o.user?.name || o.invoiceDetails?.customer?.name || "N/A",
    customerEmail: o.user?.email || o.invoiceDetails?.customer?.email || "N/A",
    totalPrice: o.totalPrice,
    isPaid: o.isPaid,
    orderStatus: o.orderStatus,
  }));

  res.json(invoices);
});

// @desc    Email the generated invoice to the customer on file for the order.
// @route   POST /api/orders/admin/order/:id/invoice/email
// @access  Private/Admin
const emailInvoiceToCustomer = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).populate(
    "user",
    "name email",
  );

  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }
  if (!order.invoiceDetails) {
    res.status(400);
    throw new Error("Generate the invoice before emailing it");
  }

  const recipientEmail =
    order.user?.email || order.invoiceDetails.customer?.email;
  if (!recipientEmail || recipientEmail === "N/A") {
    res.status(400);
    throw new Error("This order has no customer email on file");
  }
  // (14 Dec 2026) the server-made PDF and the email show today's Paid/Unpaid/Refunded, not the state when it was made
  const invoice = liveInvoice(order);

  // Two steps that can fail for different reasons — the admin is told which one (it used to be one message for
  // both, so nobody knew whether to fix Chrome on the server or the email settings).
  // 1. the PDF. Normally the admin page sends the one it made in the browser (the same file as Download PDF) —
  //    the live server can't run Chrome (22 Oct 2026: its restricted login has no /tmp and none of Chrome's
  //    system libraries). Without one, Chrome on the server makes it from the same template.
  let pdfBuffer;
  const sent = typeof req.body?.pdfBase64 === "string" ? Buffer.from(req.body.pdfBase64, "base64") : null;
  if (sent) {
    if (sent.length > 10 * 1024 * 1024 || sent.subarray(0, 5).toString("latin1") !== "%PDF-") {
      res.status(400);
      throw new Error("The invoice PDF from the page isn't a valid PDF. Reload the page and try again.");
    }
    pdfBuffer = sent;
  }
  try {
    pdfBuffer ||= await generateInvoicePdfBuffer(invoice);
  } catch (err) {
    console.error("❌ Invoice PDF failed (Chrome for invoice PDFs on the server):", err?.message || err);
    return res.status(500).json({
      message:
        "Couldn't make the invoice PDF on the server — its Chrome for PDFs isn't working (see docs/DEPLOYMENT.md, step 4b). Use Download PDF and send it yourself for now.",
    });
  }

  // 2. the email, through the mail service in server/.env (EMAIL_HOST …)
  try {
    await sendEmail({
      email: recipientEmail,
      status: "INVOICE",
      invoice,
      attachments: [
        {
          filename: `${order.invoiceDetails.invoiceNumber}.pdf`,
          content: pdfBuffer,
        },
      ],
    });
    res.json({ message: `Invoice emailed to ${recipientEmail}` });
  } catch (err) {
    console.error("❌ Invoice email failed (mail service):", err?.code || "", err?.message || err);
    res.status(500).json({
      message:
        "The invoice PDF was made, but the email service didn't send it — check the email settings (EMAIL_…) in the server's .env. Use Download PDF and send it yourself for now.",
    });
  }
});
// @desc  getlocations
// @route GET /api/incomebycity
// @access Private/Admin
const incomebycity = asyncHandler(async (req, res) => {
  // (14 Dec 2026) ...EARNED: cancelled/refunded and returned orders used to stay in the income (isPaid is never cleared)
  const orders = await Order.find({ isPaid: true, ...EARNED, ...LIVE_ORDERS });

  const totalIncome = orders.reduce((acc, order) => acc + order.totalPrice, 0);
  const formattedTotalIncome = `Rs.${totalIncome}`;

  const incomeByCity = orders.reduce((acc, order) => {
    const city = order.shippingAddress.city || "Unknown";
    acc[city] = (acc[city] || 0) + order.totalPrice;
    return acc;
  }, {});

  res.setHeader("Cache-Control", "no-store");
  res.json({
    totalIncome: formattedTotalIncome,
    incomeByCity: Object.entries(incomeByCity).map(([city, income]) => ({
      city,
      income: `Rs. ${income}`,
    })),
  });
});

// @desc    Fetch transaction details with filters
// @route   GET /api/orders/transactions
// @access  Private/Admin
const getTransactions = asyncHandler(async (req, res) => {
  let { startDate, endDate, paymentType, status } = req.query;

  let query = {};

  if (startDate && endDate) {
    query.createdAt = {
      $gte: new Date(startDate),
      $lte: new Date(endDate),
    };
  }

  paymentType = plainQuery(paymentType); // (14 Dec 2026) plain text only, see plainQuery
  if (paymentType) {
    query.paymentMethod = paymentType;
  }

  if (status) {
    // (14 Dec 2026) Paid / Unpaid leave out cancelled and returned orders (...EARNED): a refunded order used to be
    // listed as paid money, a cancelled cash-on-delivery one as money still to come
    if (status === "Paid") {
      Object.assign(query, EARNED, { isPaid: true });
    } else if (status === "Unpaid") {
      Object.assign(query, EARNED, { isPaid: false });
    } else if (status === "Delivered") {
      query.isDelivered = true;
    }
  }

  const transactions = await Order.find({ ...query, ...LIVE_ORDERS }).select(
    "createdAt paymentMethod isPaid isDelivered totalPrice taxPrice shippingPrice orderItems cgstPrice sgstPrice igstPrice",
  );

  res.json(transactions);
});

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

const safeEqualHex = (a, b) => {
  const x = Buffer.from(String(a || ""), "utf8");
  const y = Buffer.from(String(b || ""), "utf8");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// (14 Dec 2026) a checkout that ended without an order: its money was refunded, or the refund failed (done by hand)
const ENDED_UNPLACED = ["REFUNDED", "FAILED"];

// Shared by the verify endpoint and the webhook: confirms the payment with
// Razorpay itself (not the browser), then creates the order exactly once.
// If stock ran out while the customer was paying, the payment is refunded.
const completeOnlineCheckout = async (pending, paymentId) => {
  if (pending.order) return Order.findById(pending.order);
  if (ENDED_UNPLACED.includes(pending.status)) { // (14 Dec 2026) also FAILED: a refund that failed (refundCheckout)
    const err = new Error(pending.failureReason || "Payment was refunded");
    err.status = 409;
    throw err;
  }

  // The Razorpay SDK rejects with plain objects ({ statusCode, error }), not Errors.
  const rzpError = (e, fallback) => {
    const err = new Error(e?.error?.description || e?.message || fallback);
    err.status = e?.statusCode >= 400 && e?.statusCode < 500 ? 400 : 502;
    return err;
  };

  let payment;
  try {
    payment = await razorpay.payments.fetch(paymentId);
  } catch (e) {
    throw rzpError(e, "Payment not found");
  }
  if (payment.order_id !== pending.razorpayOrderId) {
    const err = new Error("Payment does not belong to this order");
    err.status = 400;
    throw err;
  }
  if (Number(payment.amount) !== pending.amountPaise || payment.currency !== "INR") {
    const err = new Error("Payment amount mismatch");
    err.status = 400;
    throw err;
  }
  if (payment.status === "authorized") {
    try {
      payment = await razorpay.payments.capture(paymentId, pending.amountPaise, "INR");
    } catch (e) {
      throw rzpError(e, "Couldn't capture the payment");
    }
  }
  if (payment.status !== "captured") {
    const err = new Error(`Payment not completed (status: ${payment.status})`);
    err.status = 400;
    throw err;
  }

  // (14 Dec 2026) only the caller that claims this checkout places the order (or refunds); any other waits for it
  const mine = await claimCheckout(pending._id);
  if (!mine) {
    const done = await outcomeOf(pending._id);
    if (done) return done;
    const err = new Error("Your payment is still being confirmed. Please wait a minute and check again, or look in My Orders.");
    err.status = 503;
    throw err;
  }
  pending = mine;

  try {
    // (14 Dec 2026) a design changed or deleted while paying: no order, the money goes back (the refund below)
    if (await designsChanged(pending.designs, pending.quote?.lines)) {
      const err = new Error("Your design was changed or deleted while you were paying, so this order wasn't placed");
      err.status = 409;
      throw err;
    }
    const order = await placeOrder({
      userId: pending.user,
      quote: pending.quote,
      paymentMethod: "RAZORPAY",
      payment: { id: payment.id, orderId: pending.razorpayOrderId, status: payment.status },
    });
    pending.order = order._id;
    pending.status = "COMPLETED";
    await pending.save();
    return order;
  } catch (err) {
    if (err.status === 409) {
      // Out of stock after payment — give the money back.
      err.message = await refundCheckout(pending, payment.id, err.message);
    } else {
      // something else went wrong: the claim is let go, so the next try (Check again, or Razorpay's webhook) can place it
      pending.status = "PENDING";
      await pending.save().catch((e) => console.error("[razorpay] checkout claim not let go:", e.message));
    }
    throw err;
  }
};

// (14 Dec 2026) Gives a paid checkout's money back when its order can't be placed; returns what the customer is told.
// A refund Razorpay refused (or that timed out) used to be logged only: the checkout was still marked REFUNDED, the
// customer was told "Your payment has been refunded", nobody at the shop knew, and the checkout record is deleted
// after 7 days. Now it is marked FAILED (later tries get the same answer, nothing is placed or refunded twice), the
// customer is told the truth, and the shop is emailed with the payment to refund by hand.
export const refundCheckout = async (pending, paymentId, reason, { gateway = razorpay, tellShop = tellShopCheckoutRefundFailed } = {}) => {
  let refundError = null;
  try {
    await gateway.payments.refund(paymentId, { amount: pending.amountPaise });
  } catch (e) {
    refundError = String(e?.error?.description || e?.message || "Razorpay refused the refund").slice(0, 300);
    console.error("[razorpay] refund failed:", e?.error || e?.message);
  }
  pending.status = refundError ? "FAILED" : "REFUNDED";
  pending.failureReason = refundError
    ? `${reason}. We couldn't refund your payment automatically, so we'll refund it to you within 2 working days.`
    : `${reason}. Your payment has been refunded.`;
  await pending.save();
  if (refundError) {
    await tellShop({
      razorpayOrderId: pending.razorpayOrderId,
      paymentId,
      amount: pending.amountPaise / 100,
      user: pending.user,
      reason,
      error: refundError,
    });
  }
  return pending.failureReason;
};

// (14 Dec 2026) One caller at a time per checkout. The browser's verify and Razorpay's two webhooks (payment.captured,
// order.paid) can arrive at the same moment. For the last piece in stock, one used to place the order while another
// found no stock left and refunded the money — an order sent out with its payment given back. Now each caller first
// claims the checkout in one database step; a claim left by a server that stopped mid-way is taken over after 2 minutes
// (placing is safe to repeat: an order already made for the payment is returned, not made twice).
const PLACING_STALE_MS = 2 * 60 * 1000;
export const claimCheckout = (id) =>
  PendingCheckout.findOneAndUpdate(
    { _id: id, order: null, $or: [{ status: "PENDING" }, { status: "PLACING", updatedAt: { $lt: new Date(Date.now() - PLACING_STALE_MS) } }] },
    { $set: { status: "PLACING" } },
    { new: true },
  );
// Another caller holds the claim: wait for its outcome — the order, or the refund (a 409) — up to about 20 seconds.
// null = that caller let go without an outcome (the payment can be confirmed again).
export const outcomeOf = async (id, { tries = 40, waitMs = 500 } = {}) => {
  for (let i = 0; i < tries; i++) {
    const p = await PendingCheckout.findById(id);
    if (p?.order) return Order.findById(p.order);
    if (ENDED_UNPLACED.includes(p?.status)) {
      const err = new Error(p.failureReason || "Payment was refunded");
      err.status = 409;
      throw err;
    }
    if (!p || p.status === "PENDING") return null;
    await new Promise((r) => setTimeout(r, waitMs));
  }
  return null;
};

// @desc   Start an online payment: price on the server, remember it, create the Razorpay order
// @route  POST /api/orders/razorpay
// @access Private
const createRazorpayOrder = asyncHandler(async (req, res) => {
  if (isTester(req.user)) {
    res.status(400);
    throw new Error("Test mode: pay with Cash on Delivery, so no real money moves.");
  }
  const quote = await buildQuote(req.user, req.body);
  await assertInStock(quote.lines);

  const amountPaise = Math.round(quote.pricing.total * 100);
  const razorpayOrder = await razorpay.orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt: `chk_${Date.now()}`,
    notes: { userId: req.user._id.toString() },
  });

  await PendingCheckout.create({
    razorpayOrderId: razorpayOrder.id,
    user: req.user._id,
    source: quote.source,
    quote,
    amountPaise,
    designs: await designFingerprints(quote.lines), // checked again when the payment comes back (14 Dec 2026)
  });

  res.json({
    id: razorpayOrder.id,
    amount: razorpayOrder.amount,
    currency: razorpayOrder.currency,
    keyId: process.env.RAZORPAY_KEY_ID,
    priceBreakdown: quote.pricing,
    coupon: quote.coupon,
  });
});

// @desc   Verify an online payment and create the order
// @route  POST /api/orders/razorpay/verify
// @access Private
const verifyRazorpayPayment = asyncHandler(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    res.status(400);
    throw new Error("Missing payment fields");
  }

  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");
  if (!safeEqualHex(expected, razorpay_signature)) {
    res.status(400);
    throw new Error("Invalid payment signature");
  }

  const pending = await PendingCheckout.findOne({ razorpayOrderId: razorpay_order_id });
  if (!pending || !sameId(pending.user, req.user._id)) {
    res.status(404);
    throw new Error("Checkout not found");
  }

  const order = await completeOnlineCheckout(pending, razorpay_payment_id);
  res.status(201).json(order);
});

// Allowed admin status changes. Forward jumps are allowed (small teams often
// skip steps), going backwards is not.
const STATUS_FLOW = ["CREATED", "CONFIRMED", "PACKED", "OUT_FOR_DELIVERY", "DELIVERED"];
const canMoveTo = (from, to) => {
  if (from === to) return true;
  if (to === "CANCELLED") return ["CREATED", "CONFIRMED", "PACKED"].includes(from);
  if (to === "RETURN_APPROVED") return from === "DELIVERED";
  if (to === "RETURN_COMPLETED") return from === "RETURN_APPROVED";
  const a = STATUS_FLOW.indexOf(from);
  const b = STATUS_FLOW.indexOf(to);
  return a !== -1 && b !== -1 && b > a;
};

// @desc    Update order status (admin)
// @route   PUT /api/orders/:id/updateorderstatus
// @access  Private/Admin
const updateOrderStatus = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate("user", "email name")
    .populate("orderItems.product");

  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }

  const previousStatus = order.orderStatus;
  const newStatus = String(req.body.status || "").toUpperCase();

  if (!Order.schema.path("orderStatus").enumValues.includes(newStatus)) {
    res.status(400);
    throw new Error(`Unknown status "${req.body.status}"`);
  }
  if (!canMoveTo(previousStatus, newStatus)) {
    res.status(400);
    throw new Error(`Can't change an order from ${previousStatus} to ${newStatus}`);
  }
  if (previousStatus === newStatus) {
    return res.json({ message: "Order status unchanged" });
  }

  if (newStatus === "CANCELLED") {
    // the shared cancel (services/orderCancel.js): stock and coupon back, refund through Razorpay, emails
    const done = await cancelOrder(order._id, { by: "admin", from: ["CREATED", "CONFIRMED", "PACKED"] });
    return res.json({ message: cancelMessage(refundOf(done)), statusUndo: null, isPaid: done.isPaid, refund: refundOf(done) });
  }

  order.orderStatus = newStatus;
  // remembered so a wrong pick can be undone for UNDO_MINUTES (a cancel goes through cancelOrder above)
  order.statusUndo = { from: previousStatus, at: new Date(), autoPaid: false };
  if (newStatus === "DELIVERED") {
    order.deliveredAt = Date.now();
    if (order.paymentMethod === "COD" && !order.isPaid) {
      order.isPaid = true;
      order.paidAt = Date.now();
      order.statusUndo.autoPaid = true;
    }
  }
  await order.save();

  if (["PACKED", "OUT_FOR_DELIVERY"].includes(newStatus)) {
    await sendEmail({ email: order.user?.email, status: newStatus, order }).catch((e) =>
      console.error("[order] status email failed:", e.message),
    );
  }

  res.json({
    message: "Order status updated successfully",
    statusUndo: order.statusUndo || null,
    isPaid: order.isPaid,
  });
});

// @desc    Undo the admin's last status change (within UNDO_MINUTES; never a cancel)
// @route   PUT /api/orders/:id/undostatus
// @access  Private/Admin
const UNDO_MINUTES = 15;
const EMAILED = ["PACKED", "OUT_FOR_DELIVERY"]; // statuses whose change emails the customer
const undoOrderStatus = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).populate("user", "email name");
  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }
  const undo = order.statusUndo;
  if (!undo?.from || !undo.at || order.orderStatus === "CANCELLED" || Date.now() - new Date(undo.at).getTime() > UNDO_MINUTES * 60_000) {
    res.status(400);
    throw new Error(`Only the last change, within ${UNDO_MINUTES} minutes, can be undone.`);
  }
  if (order.orderStatus === "DELIVERED") {
    order.deliveredAt = undefined;
    if (undo.autoPaid) {
      order.isPaid = false;
      order.paidAt = undefined;
    }
  }
  const was = order.orderStatus;
  order.orderStatus = undo.from;
  order.statusUndo = undefined;
  await order.save();
  // the customer was emailed about the mistaken status: send a short correction so the email and the site agree
  let note = "";
  if (EMAILED.includes(was)) {
    if (!order.user?.email) note = " The customer has no email on file.";
    else
      note = await sendEmail({ email: order.user.email, status: "CORRECTION", order, correction: { wrongStatus: was } })
        .then(() => " The customer has been sent a correction email.")
        .catch((e) => {
          console.error("[order] correction email failed:", e.message);
          return " The correction email couldn't be sent — please contact the customer.";
        });
  }
  res.json({
    status: order.orderStatus,
    isPaid: order.isPaid,
    message: `Back to ${order.orderStatus} (was ${was}).${note}`,
  });
});

// what the admin is told after a cancel, about the money
const cancelMessage = (r) =>
  !r
    ? "Order cancelled. Nothing was paid, so nothing to refund. The customer has been emailed."
    : r.status === "processed" || r.status === "pending"
      ? `Order cancelled and ₹${r.amount} refunded through Razorpay. The customer has been emailed.`
      : `Order cancelled, but the refund of ₹${r.amount} must be done by hand in the Razorpay dashboard (${r.error}).`;

// @desc    The customer cancels their own order (7 Nov 2026, services/orderCancel.js): straight away while it is not
//          packed and its print files have not gone to the print team; after that (up to packed) it becomes a
//          request the shop approves or declines. A paid order is refunded through Razorpay; the customer is emailed.
// @route   PUT /api/orders/:id/cancel   { reason? }
// @access  Private (the order's owner)
const cancelMyOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).select("user orderStatus printFiles cancelRequest isPaid");
  if (!order || String(order.user) !== String(req.user._id)) {
    res.status(404);
    throw new Error("Order not found");
  }
  const mode = customerCancelMode(order);
  if (mode === "now") {
    const done = await cancelOrder(order._id, { by: "customer", from: ["CREATED", "CONFIRMED"] });
    const r = refundOf(done);
    return res.json({
      status: done.orderStatus,
      order: forCustomer(done),
      message: !r
        ? "Your order is cancelled."
        : ["processed", "pending"].includes(r.status)
          ? `Your order is cancelled. ₹${r.amount} will be refunded to the same payment method in 5–7 working days.`
          : `Your order is cancelled. We will refund ₹${r.amount} to you within 2 working days.`,
    });
  }
  if (mode === "ask") {
    const asked = await requestCancel(order._id, { reason: req.body?.reason });
    return res.json({
      status: asked.orderStatus,
      order: forCustomer(asked),
      message: `${asked.orderStatus === "PACKED" ? "Your order is already packed" : "Your tee may already be printing"}, so we've sent your request to the shop. We'll email you our answer soon.`,
    });
  }
  res.status(400);
  throw new Error(
    mode === "asked"
      ? "You've already asked to cancel this order. We'll email you our answer soon."
      : order.cancelRequest?.status === "declined"
        ? "Your tee was already being made, so this order couldn't be cancelled. Please contact us if you need help."
        : `This order is ${order.orderStatus.toLowerCase().replace(/_/g, " ")}, so it can't be cancelled here. Please contact us and we'll help.`,
  );
});

// @desc    The shop's answer to a customer's cancel request
// @route   PUT /api/orders/:id/cancel-request   { decision: "approve" | "decline" }
// @access  Admin
const answerCancelRequest = asyncHandler(async (req, res) => {
  const decision = String(req.body?.decision || "");
  const order = await decideCancelRequest(req.params.id, decision);
  res.json({
    order,
    message: decision === "decline" ? "Request declined. The customer has been emailed that the tee is already being made." : cancelMessage(refundOf(order)),
  });
});

// @desc   Get order statuses count
// @route  GET /api/orders/status-count
// @access Admin
const getOrderStatusCounts = asyncHandler(async (req, res) => {
  const count = (orderStatus) => Order.countDocuments({ orderStatus, ...LIVE_ORDERS });
  const created = await count("CREATED");
  const cancelled = await count("CANCELLED");
  const confirmed = await count("CONFIRMED");
  const packed = await count("PACKED");
  const outForDelivery = await count("OUT_FOR_DELIVERY");
  const returnApproved = await count("RETURN_APPROVED");
  const returnCompleted = await count("RETURN_COMPLETED");
  const delivered = await count("DELIVERED");

  const allOrders =
    created +
    confirmed +
    packed +
    outForDelivery +
    returnApproved +
    returnCompleted +
    delivered;

  res.json({
    allOrders,
    created,
    cancelled,
    confirmed,
    packed,
    outForDelivery,
    returnApproved,
    returnCompleted,
    delivered,
  });
});

// @desc   Create billing invoice
// @route  POST /api/orders/billinginvoice
// @access Private/Admin
const createBillingInvoice = asyncHandler(async (req, res) => {
  const { logo, from, to, date, items, notes, signature } = req.body;
  // (14 Dec 2026) no items (or not a list) used to crash here with a 500
  if (!Array.isArray(items) || !items.length) {
    res.status(400);
    throw new Error("Add at least one item to the invoice");
  }

  const normalizedItems = items.map((item) => ({
    description: item.description,
    hsnCode: item.hsnCode || "6109",
    rate: item.rate,
    qty: item.qty,
    cgst: item.cgst || 0,
    sgst: item.sgst || 0,
    amount: item.rate * item.qty,
  }));

  const subtotal = normalizedItems.reduce(
    (sum, item) => sum + item.rate * item.qty,
    0,
  );
  const cgstTotal = normalizedItems.reduce(
    (sum, item) => sum + ((item.cgst || 0) / 100) * item.rate * item.qty,
    0,
  );
  const sgstTotal = normalizedItems.reduce(
    (sum, item) => sum + ((item.sgst || 0) / 100) * item.rate * item.qty,
    0,
  );
  const total = subtotal + cgstTotal + sgstTotal;

  const invoice = new BillingInvoice({
    logo,
    from,
    to,
    date,
    items: normalizedItems,
    subtotal,
    cgstTotal,
    sgstTotal,
    total,
    notes,
    signature,
  });

  const createdInvoice = await invoice.save();

  res.status(201).json({
    message: "Billing invoice created successfully",
    invoice: createdInvoice,
  });
});

// @desc   Get billing invoice by number
// @route  GET /api/orders/billinginvoice/:invoiceNumber
// @access Private/Admin
const getBillingInvoiceByNumber = asyncHandler(async (req, res) => {
  const invoice = await BillingInvoice.findOne({
    invoiceNumber: req.params.invoiceNumber,
  });

  if (!invoice) {
    res.status(404);
    throw new Error("Invoice not found");
  }

  res.json(invoice);
});

const getIncomeByPincode = asyncHandler(async (req, res) => {
  const data = await Order.aggregate([
    {
      $match: {
        "shippingAddress.pin": { $ne: null },
        isPaid: true,
        ...EARNED, // (14 Dec 2026) cancelled/refunded and returned orders are not income
        ...LIVE_ORDERS,
      },
    },
    {
      $group: {
        _id: "$shippingAddress.pin",
        income: { $sum: "$totalPrice" },
      },
    },
    {
      $project: {
        _id: 0,
        pinCode: "$_id",
        income: 1,
      },
    },
    { $sort: { income: -1 } },
  ]);

  res.status(200).json(data);
});

// @desc    Razorpay webhook — safety net if the browser closes after paying
//          (before /razorpay/verify runs). Configure in the Razorpay dashboard
//          with events payment.captured + order.paid and set RAZORPAY_WEBHOOK_SECRET.
// @route   POST /api/orders/razorpay/webhook   (mounted with express.raw in server.js)
// @access  Public (verified by signature)
const razorpayWebhook = async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ message: "Webhook not configured" });

  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
  const digest = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  if (!safeEqualHex(digest, req.headers["x-razorpay-signature"])) {
    return res.status(400).json({ message: "Invalid webhook signature" });
  }

  try {
    const payload = JSON.parse(rawBody.toString("utf8"));
    const payment = payload?.payload?.payment?.entity;

    // a refund that finished (or failed) after the cancel (services/orderCancel.js)
    if (["refund.processed", "refund.failed"].includes(payload.event)) await refundUpdate(payload?.payload?.refund?.entity);
    if (["payment.captured", "order.paid"].includes(payload.event) && payment?.order_id) {
      const pending = await PendingCheckout.findOne({ razorpayOrderId: payment.order_id });
      if (pending) await completeOnlineCheckout(pending, payment.id);
    }
    res.json({ status: "ok" });
  } catch (error) {
    console.error("[razorpay] webhook error:", error.message);
    // 409 = already handled (refunded); don't make Razorpay retry it.
    res.status(error.status === 409 ? 200 : 500).json({ message: error.message });
  }
};

// @desc   Delete orders — for clearing the TEST orders made while checking the site (Admin → Orders → tick →
//         "Delete selected"; to be taken out again after the clean-up, 21 Oct 2026). For each order: a copy is
//         saved first (DeletedOrder), its stock is put back (a cancelled order already gave it back), then it is
//         deleted — with its invoice, which lives inside the order. restartInvoiceNumbers: when no invoice of this
//         year is left, the next invoice is IDT-<year>-000001 again (never while one is left: no two alike).
// @route  POST /api/orders/admin/delete   { ids: [...], restartInvoiceNumbers?: boolean }
// @access Admin only
const deleteOrders = asyncHandler(async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(String))]
    .filter((id) => mongoose.isValidObjectId(id))
    .slice(0, 500);
  if (!ids.length) {
    res.status(400);
    throw new Error("Choose the orders to delete.");
  }
  const orders = await Order.find({ _id: { $in: ids } }).lean();
  let deleted = 0;
  let invoices = 0;
  for (const order of orders) {
    await DeletedOrder.create({ order, deletedBy: req.user._id }); // (if this fails, nothing is deleted)
    if (order.orderStatus !== "CANCELLED") {
      await returnStock((order.orderItems || []).map((i) => ({ product: i.product || null, size: i.size, qty: i.qty })));
    }
    await Order.deleteOne({ _id: order._id });
    deleted += 1;
    if (order.invoiceDetails) invoices += 1;
  }

  let restarted = false;
  let note = "";
  if (req.body.restartInvoiceNumbers) {
    const year = new Date().getFullYear();
    const left = await Order.countDocuments({ "invoiceDetails.invoiceNumber": { $regex: `^IDT-${year}-` } });
    if (left === 0) {
      await Counter.updateOne({ _id: `invoice-${year}` }, { $set: { seq: 0 } });
      restarted = true;
    } else {
      note = ` Invoice numbers weren't restarted: ${left} invoice${left === 1 ? " is" : "s are"} from ${year} still there.`;
    }
  }
  const year = new Date().getFullYear();
  res.json({
    deleted,
    invoices,
    restarted,
    message:
      `${deleted} order${deleted === 1 ? "" : "s"} deleted` +
      (invoices ? `, with ${invoices} invoice${invoices === 1 ? "" : "s"}` : "") +
      "." +
      (restarted ? ` The next invoice will be IDT-${year}-000001.` : "") +
      note,
  });
});

export {
  deleteOrders,
  addorderitems,
  getOrderById,
  updateOrderToPaid,
  GetMyOrders,
  GetOrders,
  updateOrderToDelivered,
  getUndeliveredOrders,
  getOrdersForDeliveryPerson,
  acceptOrder,
  rejectOrder,
  markOrderAsCompleted,
  markOrderAsReturned,
  assignOrderToDeliveryPerson,
  generateInvoice,
  getAllInvoices,
  emailInvoiceToCustomer,
  incomebycity,
  getTransactions,
  getOrderStatusCounts,
  updateOrderStatus,
  undoOrderStatus,
  cancelMyOrder,
  answerCancelRequest,
  getCheckoutQuote,
  createBillingInvoice,
  getBillingInvoiceByNumber,
  createRazorpayOrder,
  verifyRazorpayPayment,
  getIncomeByPincode,
  razorpayWebhook,
};
