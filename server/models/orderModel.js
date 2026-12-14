import mongoose from "mongoose";

const shippingRateSchema = mongoose.Schema(
  {
    serviceType: { type: String, required: true },
    totalNetCharge: { type: Number, required: true },
    estimatedDeliveryDate: { type: String, default: "N/A" },
    currency: { type: String, default: "INR" }, // the shop sells in rupees only (was "USD")
  },
  { timestamps: true },
);

const transactionSchema = mongoose.Schema(
  {
    deliveryPerson: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: ["deposit", "withdrawal"],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    rejectionReason: {
      type: String,
    },
  },
  { timestamps: true },
);

const orderSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: "User",
    },
    deliveryPerson: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    orderItems: [
      {
        name: { type: String, required: true },
        qty: { type: Number, required: true },
        image: { type: String },
        price: { type: Number, required: true },
        size: { type: String, required: true },
        // Exactly one of product / customization is set.
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Product",
        },
        customization: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Customization",
        },
      },
    ],
    shippingAddress: {
      // ✅ NEW — collected on the checkout Shipping Details step
      firstName: { type: String, default: "" },
      lastName: { type: String, default: "" },
      email: { type: String, default: "" },
      secondaryPhone: { type: String, default: "" },

      // existing fields — unchanged
      doorNo: { type: String, default: "" },
      street: { type: String, default: "" },
      nearestLandmark: { type: String, default: "" },
      city: { type: String, default: "" },
      state: { type: String, default: "" },
      pin: { type: Number, default: "" },
      country: { type: String, default: "" },
      phoneNumber: { type: Number, default: null },
    },
    paymentMethod: {
      type: String,
      required: true,
    },
    orderStatus: {
      type: String,
      enum: [
        "CREATED",
        "CONFIRMED",
        "PACKED",
        "OUT_FOR_DELIVERY",
        "RETURN_APPROVED",
        "RETURN_COMPLETED",
        "DELIVERED",
        "CANCELLED",
      ],
      default: "CREATED",
    },
    cancelledAt: { type: Date },
    // who cancelled, the customer's request when the order was too far along, and the money (7 Nov 2026,
    // services/orderCancel.js)
    cancelledBy: { type: String, default: null }, // "customer" | "admin"
    cancelRequest: {
      status: { type: String }, // "pending" | "approved" | "declined"
      at: { type: Date },
      reason: { type: String },
      decidedAt: { type: Date },
    },
    refund: {
      id: { type: String }, // Razorpay refund id
      status: { type: String }, // "processed" | "pending" | "failed" | "manual"
      amount: { type: Number },
      at: { type: Date },
      error: { type: String },
    },
    // the admin's last status change, so a wrong pick can be undone for a short while (not a cancel)
    statusUndo: {
      from: { type: String },
      at: { type: Date },
      autoPaid: { type: Boolean }, // DELIVERED marked a cash-on-delivery order paid
    },
    size: { type: String, required: false },
    paymentResult: {
      id: { type: String },
      status: { type: String },
      update_time: { type: String },
      email_adress: { type: String },
    },
    razorpayOrderId: { type: String, default: null },
    shippingRates: { type: [shippingRateSchema], default: [] },

    cgstPrice: { type: Number, default: 0 },
    sgstPrice: { type: Number, default: 0 },
    // delivery to another state than the business's: the whole GST is IGST (CGST/SGST are 0) — from 18 Oct 2026
    igstPrice: { type: Number, default: 0 },
    // true: prices include GST (from 16 Oct 2026) — cgst/sgst are the part of the price that is tax, not added on top
    gstIncluded: { type: Boolean, default: false },

    taxPrice: { type: Number, required: true },
    shippingPrice: { type: Number, required: true },
    totalPrice: { type: Number, required: true },

    isPaid: { type: Boolean, required: true, default: false },
    paidAt: { type: Date },

    coupon: {
      code: { type: String },
      percentage: { type: Number },
      discountAmount: { type: Number },
    },

    invoiceNumber: { type: String, default: null },
    // print files sent to the print team (Admin → Orders → Designs & print files → Send to print team, 6 Nov 2026):
    // the ZIP is kept on this server for a while and emailed as a link
    printFiles: {
      type: [new mongoose.Schema({ fileName: String, bytes: Number, token: String, expiresAt: Date, keepUntil: Date, sentTo: String, sentAt: Date, sentBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" } }, { _id: false })],
      default: [],
    },
    // the admin's note for the print team (8 Nov 2026): on the order sheet and every job card of the order
    printNote: { type: String, default: "", maxlength: 1000 },
    // a test order (5 Nov 2026): placed by a team account trying the shop as a customer. Not a sale: left out of
    // the orders list, the counts, the money pages and the print sheets; no copy of its emails to the shop inbox.
    isTest: { type: Boolean, default: false, index: true },

    deliveredAt: { type: Date },

    invoiceDetails: { type: Object, default: null },
    // (14 Dec 2026) set while one request is making this order's invoice, so two can't each take an IDT number
    invoiceClaimedAt: { type: Date },
    // (14 Dec 2026) the delivery person's reason for a return — it was set by the controller but not kept (no field)
    returnReason: { type: String, maxlength: 500 },
    transaction: { type: [transactionSchema], default: [] },
  },
  { timestamps: true },
);

// One order per Razorpay payment order — blocks replaying a payment into
// several orders. Partial so the many COD orders without one don't collide.
orderSchema.index(
  { razorpayOrderId: 1 },
  { unique: true, partialFilterExpression: { razorpayOrderId: { $type: "string" } } },
);

const Order = mongoose.model("Order", orderSchema);
// add to any query that should see real orders only
export const LIVE_ORDERS = { isTest: { $ne: true } };
export default Order;
