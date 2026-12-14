import express from "express";
const router = express.Router();
import zipUpload from "../multer/zipUpload.js";

import {
  getProducts,
  getCategories,
  deleteProduct,
  createProduct,
  updateProduct,
  uploadProducts,
  addToCart,
  getCart,
  deleteCartItem,
  getProductById,
  approveReview,
  rejectReview, 
  unapproveReview,
  toggleFeaturedReview, 
  respondToReview, 
  getPendingReviews,
  getPendingReviewsCount, 
  getAllReviews,
  getFeaturedReviews, 
  getReviewEligibility, 
  deleteReviewById,
  getProductBySku,
  updateGroupCommonFields,
  addVariantToGroup,
  updateProductGroup,
  getProductFullById,
  getProductsByGroupId,
  markReviewHelpful,
  markReviewNotHelpful,
  getProductGroup,
  updateVariant,
  createProductReview,
} from "../controllers/productControler.js";

import {
  uploadProductFiles,
  uploadMultipleImages,
  uploadReviewImages,
} from "../multer/multer.js";
import { protect, adminOrSeller, adminOnly } from "../middleware/authMiddleware.js";
import rateLimit from "../middleware/rateLimit.js";
import {
  listGroups,
  wizardOptions,
  getGroup,
  createGroup,
  saveGroup,
  setGroupVisibility,
  setColourStock,
  deleteGroup,
} from "../controllers/productAdminController.js";
import optionalAuth from "../middleware/optionalAuthMiddleware.js";

// ============================================================
// ✅ RULE: All fixed-path routes MUST come before /:id routes
// ============================================================

// ── 1. SKU lookup ──
router.get("/sku/:sku", optionalAuth, getProductBySku);

// ── 2. Review routes (static paths) ──
// (14 Dec 2026) Review moderation is for admins only (the owner's decision). Any seller could list every review on
// the site, delete good reviews of other people's products, approve, feature or answer them.
router.get("/reviews/pending", protect, adminOnly, getPendingReviews);
router.get(
  "/reviews/pending-count",
  protect,
  adminOnly,
  getPendingReviewsCount,
); // ✅ NEW — sidebar badge
router.get("/reviews/all", protect, adminOnly, getAllReviews);
router.get("/reviews/featured", getFeaturedReviews); // ✅ NEW — public, homepage
router.get("/reviews/eligibility/:orderId", protect, getReviewEligibility); // ✅ NEW — My Orders
router.delete("/reviews/:reviewId", protect, adminOnly, deleteReviewById);

// (14 Dec 2026) writing a review (with up to 5 photos) is counted per customer before anything is stored: one login
// could post photos in a loop. 10 tries in 15 minutes is plenty for real reviews.
const reviewLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  key: (req) => req.user?._id,
  message: "You've sent a few reviews already. Please wait a few minutes and try again.",
});

// ── 3. Cart ──
router.get("/getcart", protect, getCart);

// ── 4. Create / Upload ──
router.post(
  "/create",
  protect,
  adminOrSeller,
  uploadProductFiles,
  createProduct,
);
router.post(
  "/upload",
  protect,
  adminOrSeller,
  zipUpload.single("file"),
  uploadProducts,
);
router.get("/categories", optionalAuth, getCategories);
// ── Admin → Ready-made (wizard + list); sellers see only their own ──
router.get("/admin/options", protect, adminOrSeller, wizardOptions);
router.get("/admin/groups", protect, adminOrSeller, listGroups);
router.post("/admin/groups", protect, adminOrSeller, uploadProductFiles, createGroup);
router.get("/admin/groups/:groupId", protect, adminOrSeller, getGroup);
router.put("/admin/groups/:groupId", protect, adminOrSeller, uploadProductFiles, saveGroup);
router.patch("/admin/groups/:groupId/visibility", protect, adminOrSeller, setGroupVisibility);
router.delete("/admin/groups/:groupId", protect, adminOrSeller, deleteGroup);
router.patch("/admin/colours/:id/stock", protect, adminOrSeller, setColourStock);
// ── 5. Group routes (all fixed, must be before /:id) ──
// ⚠️  /group/comman/:groupId must be before /group/:groupId
// ⚠️  /group/variant/:id   must be before /group/:groupId
router.get("/group/comman/:groupId", protect, adminOrSeller, getProductGroup);
router.put(
  "/group/variant/:id",
  protect,
  adminOrSeller,
  uploadMultipleImages,
  updateVariant,
);
router.get("/group/:groupId", optionalAuth, getProductsByGroupId);
router.put(
  "/group/:groupId/common",
  protect,
  adminOrSeller,
  uploadProductFiles,
  updateGroupCommonFields,
);
router.post(
  "/group/:groupId/variant",
  protect,
  adminOrSeller,
  uploadMultipleImages,
  addVariantToGroup,
);
router.put(
  "/group/:groupId/variant",
  protect,
  adminOrSeller,
  updateProductGroup,
);

// ── 6. Root list ──
router.get("/", optionalAuth, getProducts);

// ============================================================
// ✅ Wildcard /:id routes — ALWAYS LAST
// ============================================================

router.get("/:id/full", optionalAuth, getProductFullById);
router.post("/:id/addtocart", protect, addToCart);
router.delete("/:cartItemId/deletecart", protect, deleteCartItem);
router.post("/:id/reviews", protect, reviewLimit, uploadReviewImages, createProductReview);
// (14 Dec 2026) admins only, as the review routes above
router.put(
  "/:id/reviews/:reviewId/approve",
  protect,
  adminOnly,
  approveReview,
);
router.put(
  "/:id/reviews/:reviewId/reject",
  protect,
  adminOnly,
  rejectReview,
); // ✅ NEW
router.put(
  "/:id/reviews/:reviewId/unapprove",
  protect,
  adminOnly,
  unapproveReview,
);
router.put(
  "/:id/reviews/:reviewId/feature",
  protect,
  adminOnly,
  toggleFeaturedReview,
); // ✅ NEW
router.put(
  "/:id/reviews/:reviewId/response",
  protect,
  adminOnly,
  respondToReview,
); // ✅ NEW
router.put("/:productId/reviews/:reviewId/helpful", protect, markReviewHelpful);
router.put(
  "/:productId/reviews/:reviewId/not-helpful",
  protect,
  markReviewNotHelpful,
);

router
  .route("/:id")
  .get(optionalAuth, getProductById)
  .delete(protect, adminOrSeller, deleteProduct)
  .put(protect, adminOrSeller, uploadProductFiles, updateProduct);

export default router;
