import express from "express";
import {
  getBanners,
  addBanner,
  deleteBanner,
  addvideobanner,
  getvideobanner,
  deletevideobanner,
  addOfferBanner,
  getAllOfferBanners,
  getActiveOfferBanner,
  updateOfferBanner,
  deleteOfferBanner,
  activateOfferBanner,
} from "../controllers/bannerController.js";
import { uploadSingleImage, uploadSingleVideo } from "../multer/multer.js";
import { protect, adminOnly } from "../middleware/authMiddleware.js";

const router = express.Router();

// (14 Dec 2026) The banners are the whole site's (homepage hero video, offer strip, product banners), so adding,
// changing and removing them is for admins only — any seller could replace them. Showing them stays public.

// Banner Routes
// router.route("/banner").post(protect, admin, addBanner);
router
  .route("/banner")
  .post(protect, adminOnly, uploadSingleImage, addBanner);
router.route("/banners/:id").delete(protect, adminOnly, deleteBanner);
router.route("/banners").get(getBanners);

// VIDEO BANNERS — section-based (hero / styleOutlook / designYourOwn),
// no product link anymore. Body must include `section`.
router
  .route("/addvideobanner")
  .post(protect, adminOnly, uploadSingleVideo, addvideobanner);
router.route("/getvideobanner").get(getvideobanner);
router
  .route("/deletevideobanner/:videoId")
  .delete(protect, adminOnly, deletevideobanner);

// OFFER BANNERS
router.post("/offerbanner", protect, adminOnly, addOfferBanner);
router.get("/offerbanner", getActiveOfferBanner);
router.get("/offerbanners", protect, adminOnly, getAllOfferBanners);
router.put("/offerbanner/:id", protect, adminOnly, updateOfferBanner);
router.delete("/offerbanner/:id", protect, adminOnly, deleteOfferBanner);
// ACTIVATE OFFER (Radio button)
router.put(
  "/offerbanner/activate/:id",
  protect,
  adminOnly,
  activateOfferBanner,
);
export default router;
