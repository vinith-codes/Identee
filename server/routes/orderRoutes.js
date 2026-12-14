import express from "express";
const router = express.Router();
import {
  addorderitems,
  GetMyOrders,
  getOrderById,
  GetOrders,
  updateOrderToPaid,
  updateOrderToDelivered,
  getOrdersForDeliveryPerson,
  acceptOrder,
  rejectOrder,
  markOrderAsCompleted,
  markOrderAsReturned,
  assignOrderToDeliveryPerson,
  getAllInvoices,
  emailInvoiceToCustomer,
  generateInvoice,
  incomebycity,
  getTransactions,
  getCheckoutQuote,
  getUndeliveredOrders,
  updateOrderStatus,
  undoOrderStatus,
  cancelMyOrder,
  answerCancelRequest,
  getOrderStatusCounts,
  createBillingInvoice,
  getBillingInvoiceByNumber,
  createRazorpayOrder,
  verifyRazorpayPayment,
  getIncomeByPincode,
  deleteOrders,
} from "../controllers/orderControler.js";
import {
  protect,
  admin,
  isDelivery,
  adminOnly,
} from "../middleware/authMiddleware.js";

// (14 Dec 2026) Orders, invoices, income and transactions are ADMIN only (the owner's decision). They used to be
// open to sellers too: a seller account could read every customer's orders, addresses and phone numbers and email
// any invoice. Sellers only manage their own products; no seller page uses these.


router.route("/delivery").get(protect, isDelivery, getOrdersForDeliveryPerson);
router.route("/status-count").get(protect, admin, getOrderStatusCounts);
router.route("/transactions").get(protect, admin, getTransactions);
router.route("/myorders").get(protect, GetMyOrders);
router.route("/:id/cancel").put(protect, cancelMyOrder); // the customer's own order: now, or a request (services/orderCancel.js)
router.route("/:id/cancel-request").put(protect, admin, answerCancelRequest); // the shop's answer to that request
router.route("/quote").post(protect, getCheckoutQuote);

router
  .route("/")
  .post(protect, addorderitems)
  .get(protect, admin, GetOrders);


router.route("/delivery/accept/:id").put(protect, isDelivery, acceptOrder);
router.route("/delivery/reject/:id").put(protect, isDelivery, rejectOrder);
router
  .route("/delivery/complete/:id")
  .put(protect, isDelivery, markOrderAsCompleted);
router
  .route("/delivery/return/:id")
  .put(protect, isDelivery, markOrderAsReturned);


router.route("/undelivered").get(protect, admin, getUndeliveredOrders);

router
  .route("/admin/orders/assign/:id")
  .put(protect, admin, assignOrderToDeliveryPerson);


router.route("/admin/order/:id/invoice").get(protect, admin, generateInvoice);

router.route("/admin/invoices").get(protect, admin, getAllInvoices);

// Admin → Orders → "Delete selected" (clearing test orders — to be taken out after the clean-up)
router.post("/admin/delete", protect, adminOnly, deleteOrders);

router
  .route("/admin/order/:id/invoice/email")
  .post(protect, admin, emailInvoiceToCustomer);

router.route("/admin/incomebycity").get(protect, admin, incomebycity);
router
  .route("/admin/incomebypincode")
  .get(protect, admin, getIncomeByPincode);

router
  .route("/billinginvoice")
  .post(protect, admin, createBillingInvoice);


router
  .route("/invoice/:invoiceNumber")
  .get(protect, admin, getBillingInvoiceByNumber);

router.route("/razorpay").post(protect, createRazorpayOrder);
router.route("/razorpay/verify").post(protect, verifyRazorpayPayment);


// Admin only: payment and status changes (status rules live in the controller).
router.route("/:id/pay").put(protect, admin, updateOrderToPaid);
router.route("/:id/deliver").put(protect, admin, updateOrderToDelivered);
router.route("/:id/updateorderstatus").put(protect, admin, updateOrderStatus);
router.route("/:id/undostatus").put(protect, admin, undoOrderStatus);

router.route("/:id").get(protect, getOrderById);

export default router;
