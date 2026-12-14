import express from "express";
import {
  createSubscription,
  getSubscriptions,
  updateSubscription,
  toggleSubscriptionStatus,
  getActiveSubscription,
  deleteSubscription,
  getSubscribers,
} from "../controllers/subscriptionController.js";
import {
  createSubscriptionOrder,
  confirmSubscriptionPayment,
} from "../controllers/subscriptionPaymentController.js";
import { protect, adminOnly } from "../middleware/authMiddleware.js";

const router = express.Router();

// ✅ Static routes FIRST — before any /:id routes
router.get("/active", getActiveSubscription);
router.get("/subscribers", protect, adminOnly, getSubscribers);

// (14 Dec 2026) Buying a subscription is switched off: no page sells one, and "confirm" accepted any Razorpay payment
// (for any plan, any number of times), which gave its discount for free. The code stays in
// subscriptionPaymentController.js; before switching it on again, tie each payment to a plan, a price and this
// customer, check it with Razorpay, and let it be used once.
const SUBSCRIPTIONS_SOLD = false;
const notOnSale = (req, res) => res.status(410).json({ message: "Subscriptions are not on sale." });
router.post("/confirm", protect, SUBSCRIPTIONS_SOLD ? confirmSubscriptionPayment : notOnSale);

// ✅ Then base CRUD
router
  .route("/")
  .get(protect, adminOnly, getSubscriptions)
  .post(protect, adminOnly, createSubscription);


// ✅ Parameterized routes LAST
router.post("/order/:id", protect, SUBSCRIPTIONS_SOLD ? createSubscriptionOrder : notOnSale);
router.route("/:id").put(protect, adminOnly, updateSubscription);
// (14 Dec 2026) also PATCH: the admin page (SubscriptionPlansPage) sends PATCH, so its Activate/Deactivate got a 404
router.route("/:id/toggle").put(protect, adminOnly, toggleSubscriptionStatus).patch(protect, adminOnly, toggleSubscriptionStatus);
router.delete("/:id", protect, adminOnly, deleteSubscription);

export default router;
