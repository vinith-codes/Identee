import express from "express";
const router = express.Router();
import {
  addTeamMember,
  startTestVisit,
  claimTestVisit,
  requestLoginOtp,
  verifyLoginOtp,
  completeOtpSignup,
  googleLogin,
  linkLogin,
  loginOptions,
  saveContactPhone,
  getUserProfile,
  updateUserProfile,
  getUsers,
  deleteUser,
  getUserByID,
  updateUser,
  toggleFavorite,
  getFavorites,
  getCart,
  deleteProfilePicture,
} from "../controllers/userControler.js";
import { uploadProfileImage } from "../multer/multer.js";
import {
  adminOrSeller,
  adminOnly,
  protect,
} from "../middleware/authMiddleware.js";
import rateLimit from "../middleware/rateLimit.js";

// Per-IP cap on top of the per-identifier limits in the OTP controller.
const otpIpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
// (29 Dec 2026) typing the code counts apart from asking for one: a mobile network puts many customers behind one
// address, and together they used up the 30. Guessing is still stopped by the 5 tries each code has.
const otpAnswerLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 150 });

// (14 Dec 2026) the customer list (emails, phones, addresses) is for admins only — it was open to any seller, while
// one customer's page (GET /:id) was already admin-only. The owner: sellers never see customers' personal data.
router.route("/").get(protect, adminOnly, getUsers);

// (14 Dec 2026) saving the profile (it may carry a new picture) is counted per customer before the picture is
// stored: one login could send pictures in a loop. 30 saves in 15 minutes is far more than anyone needs.
const profileLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  key: (req) => req.user?._id,
  message: "You've saved your profile many times. Please wait a few minutes and try again.",
});

// Login is OTP-only (email or mobile). See userControler.js for the flow.
router.post("/otp/request", otpIpLimiter, requestLoginOtp);
router.post("/otp/verify", otpAnswerLimiter, verifyLoginOtp);
router.post("/otp/complete", otpAnswerLimiter, completeOtpSignup);
router.get("/login-options", loginOptions); // which logins are switched on
router.post("/google", otpAnswerLimiter, googleLogin);
router.post("/link-login", protect, profileLimit, linkLogin); // a second proved login on the same account
router.post("/contact-phone", protect, profileLimit, saveContactPhone); // the login page asks a customer without one
router.route("/favorites/:id").post(protect, toggleFavorite);
router.route("/getfavorites").get(protect, getFavorites);
router.route("/cart").get(protect, getCart);

router
  .route("/profile")
  .get(protect, getUserProfile)
  .put(protect, profileLimit, uploadProfileImage, updateUserProfile);

router.delete("/profile/picture", protect, deleteProfilePicture);

// Admin → Customers → "Add an admin": give access to an email, making the account if needed
router.post("/team", protect, adminOnly, addTeamMember);
// Admin → Design Studio → Test as a customer: a one-time code, and the shop's swap of it for a test-mode login
router.post("/test-visit", protect, adminOrSeller, startTestVisit);
router.post("/test-visit/claim", otpIpLimiter, claimTestVisit);

router
  .route("/:id")
  .delete(protect, adminOnly, deleteUser)
  .get(protect, adminOnly, getUserByID)
  .put(protect, adminOnly, updateUser);

export default router;
