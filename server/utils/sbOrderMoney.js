// utils/sbOrderMoney.js — (14 Dec 2026) which orders are money the shop keeps, and an invoice's live payment state.
// Pure helpers (no database), shared by the money pages (controllers/orderControler.js, dashboardController.js).

// A cancel never clears isPaid (the refund is kept on its own, order.refund), and a finished return is money given
// back too. The income pages used to count every isPaid order, so a ₹799 order cancelled and refunded through
// Razorpay stayed in "Total income", income by city / PIN and the paid transactions.
export const NOT_EARNED = ["CANCELLED", "RETURN_COMPLETED"];
export const EARNED = Object.freeze({ orderStatus: { $nin: NOT_EARNED } });

// "Paid" / "Unpaid" / "Refunded" / "Cancelled", from the order as it is NOW
export const invoicePaymentStatus = (order) => {
  const refunded = ["processed", "pending"].includes(order?.refund?.status);
  if (order?.isPaid) return refunded ? "Refunded" : "Paid";
  return order?.orderStatus === "CANCELLED" ? "Cancelled" : "Unpaid";
};

// The saved invoice with today's payment and order state laid over it. The invoice number, items and prices stay as
// they were made; "Paid/Unpaid" used to be frozen at that moment too — a cash-on-delivery invoice made before
// delivery said UNPAID for ever (page, PDF and the copy emailed to the customer), and a refunded order's said PAID.
export const liveInvoice = (order) => {
  const saved = order?.invoiceDetails;
  if (!saved) return saved ?? null;
  return { ...saved, paymentStatus: invoicePaymentStatus(order), orderStatus: order.orderStatus };
};
