import express from "express";
import { getOfferByCouponCode,createOffer, updateOffer,getAllOffers,deleteOffer, getOnSiteOffer } from "../controllers/offerController.js";
import { protect, adminOnly } from "../middleware/authMiddleware.js";
import rateLimit from "../middleware/rateLimit.js";

const router = express.Router();

// (14 Dec 2026) checking coupon codes is counted per customer: a script could try codes without end to find one
const couponCheckLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  key: (req) => req.user?._id,
  message: "You've tried many coupon codes. Please wait a few minutes and try again.",
});

// public: the coupon shown next to prices (before "/:couponCode", which would take "on-site" as a code)
router.get("/on-site", getOnSiteOffer);
router.route("/:couponCode").get(protect, couponCheckLimit, getOfferByCouponCode);
router.route("/").post(protect, adminOnly, createOffer);
router.route("/:id").put(protect, adminOnly, updateOffer);
router.route("/").get(protect, adminOnly, getAllOffers);
router.route("/:id").delete(protect, adminOnly, deleteOffer);

export default router;
