import asyncHandler from "express-async-handler";
import Offer from "../models/OfferModel.js";

// (14 Dec 2026) a coupon code as text, trimmed and in capitals ("" when none) — a missing code used to crash
// `.toUpperCase()` with a 500
export const cleanCode = (code) => (typeof code === "string" ? code.trim().toUpperCase() : "");

const getOfferByCouponCode = asyncHandler(async (req, res) => {
  const couponCode = cleanCode(req.params.couponCode);
  const userId = req.user._id; // 🔥 important

  const offer = couponCode && (await Offer.findOne({
    code: couponCode,
  }));

  if (!offer) {
    res.status(404);
    throw new Error("Invalid coupon code");
  }
  if (offer.isActive === false) {
    res.status(400);
    throw new Error("This coupon is not active right now");
  }

  const currentDate = new Date();

  // Date validation
  if (currentDate < offer.startDate || currentDate > offer.expiryDate) {
    res.status(400);
    throw new Error("Coupon expired or not active");
  }

  // Max usage validation
  if (offer.maxUsage > 0 && offer.usedCount >= offer.maxUsage) {
    res.status(400);
    throw new Error("Coupon usage limit reached");
  }

  // Per-user validation (a standing code like "extra 10% off" may be used on every order)
  if (offer.onePerCustomer !== false && offer.usedBy.some((id) => id.equals(userId))) {
    res.status(400);
    throw new Error("You already used this coupon");
  }

  res.status(200).json({
    code: offer.code,
    offerPercentage: offer.offerPercentage,
  });
});

const createOffer = asyncHandler(async (req, res) => {
  const { offerPercentage, startDate, expiryDate, maxUsage, onePerCustomer, showOnSite } = req.body;
  const code = cleanCode(req.body.code); // (14 Dec 2026) see cleanCode
  if (!code) {
    res.status(400);
    throw new Error("Enter a coupon code");
  }

  const existingOffer = await Offer.findOne({
    code,
  });

  if (existingOffer) {
    res.status(400);
    throw new Error("Coupon code already exists");
  }

  const offer = await Offer.create({
    code,
    offerPercentage,
    startDate,
    expiryDate,
    maxUsage: maxUsage || 0,
    onePerCustomer: onePerCustomer !== false,
    showOnSite: showOnSite === true,
  });

  res.status(201).json(offer);
});

const updateOffer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { code, offerPercentage, startDate, expiryDate, maxUsage, onePerCustomer, showOnSite, isActive } = req.body;

  const offer = await Offer.findById(id);

  if (!offer) {
    res.status(404);
    throw new Error("Offer not found");
  }

  if (cleanCode(code)) offer.code = cleanCode(code); // (14 Dec 2026) text only, trimmed
  if (offerPercentage !== undefined) offer.offerPercentage = offerPercentage;
  if (startDate) offer.startDate = startDate;
  if (expiryDate) offer.expiryDate = expiryDate;
  if (maxUsage !== undefined) offer.maxUsage = maxUsage;
  if (onePerCustomer !== undefined) offer.onePerCustomer = onePerCustomer !== false;
  if (showOnSite !== undefined) offer.showOnSite = showOnSite === true;
  if (isActive !== undefined) offer.isActive = isActive !== false;

  const updatedOffer = await offer.save();
  res.status(200).json(updatedOffer);
});

// GET /api/offers/on-site (public): the coupon shown next to prices ("Extra 10% off with code …"), or null
const getOnSiteOffer = asyncHandler(async (req, res) => {
  const now = new Date();
  const offer = await Offer.findOne({ showOnSite: true, isActive: { $ne: false }, startDate: { $lte: now }, expiryDate: { $gte: now } })
    .sort({ offerPercentage: -1 })
    .select("code offerPercentage maxUsage usedCount")
    .lean();
  const usable = offer && !(offer.maxUsage > 0 && offer.usedCount >= offer.maxUsage);
  res.json(usable ? { code: offer.code, offerPercentage: offer.offerPercentage } : null);
});

const getAllOffers = asyncHandler(async (req, res) => {
  const offers = await Offer.find().sort({ createdAt: -1 });

  res.status(200).json(offers);
});
const deleteOffer = asyncHandler(async (req, res) => {
  const offer = await Offer.findById(req.params.id);

  if (!offer) {
    res.status(404);
    throw new Error("Offer not found");
  }

  await offer.deleteOne();

  res.json({
    message: "Offer deleted successfully",
  });
});

export {
  getOnSiteOffer,
  getOfferByCouponCode,
  createOffer,
  updateOffer,
  getAllOffers,
  deleteOffer,
};
