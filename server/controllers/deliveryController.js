import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import Product from "../models/productModel.js";
import { fetchFedExRates } from "../services/FedexShippingcharge.js";
import { createfedexshipment } from "../services/FedexShipment.js";
import User from "../models/userModel.js";
import Order from "../models/orderModel.js";

// get shipment rates
// @route   get/api/felivery/fedex-rates
// @access  Public
const shipmentrates = asyncHandler(async (req, res) => {
  const { userAddress, productId } = req.body;
  // (14 Dec 2026) no address (or a bad product id) used to crash with a 500
  if (!userAddress?.zip || !userAddress?.country || !mongoose.isValidObjectId(productId)) {
    res.status(400);
    throw new Error("Send the product and the delivery address (zip, country)");
  }
  const product = await Product.findById(productId);
  if (!product) {
    res.status(404);
    throw new Error("Product not found");
  }
  if (!product.shippingDetails?.originAddress?.zip || !product.shippingDetails?.weight) {
    res.status(400);
    throw new Error("This product has no shipping details (weight / pickup address)");
  }
  const senderAddress = {
    postalCode: product.shippingDetails.originAddress.zip,
    countryCode: product.shippingDetails.originAddress.country,
  };
  const recipientAddress = {
    postalCode: userAddress.zip,
    countryCode: userAddress.country,
  };
  const packageDetails = {
    weight: {
      units: "KG",
      value: product.shippingDetails.weight,
    },
  };
  const rates = await fetchFedExRates(
    senderAddress,
    recipientAddress,
    packageDetails
  );
  // console.log("✅ FedEx API Response (Rates):", JSON.stringify(rates, null, 2)); // DEBUG LOG

  res.json(rates);
});

// create  Assign to delivery
// @route   POST/api/delivery/createShipment
// @access  Public
const createShipment = asyncHandler(async (req, res) => {
  const {
    recipientName,
    street,
    city,
    nearestLandmark,
    postalCode,
    countryCode,
    productId,
    totalPrice,
  } = req.body;
  // (14 Dec 2026) nothing personal is written to the log any more: this used to log the request (name, address),
  // the whole customer record (email, phone, addresses, cart), the seller's phone and the FedEx answer
  // Validate required fields
  // Validate required fields
  if (
    !recipientName ||
    !street ||
    !city ||
    !postalCode ||
    !countryCode ||
    !productId ||
    !nearestLandmark ||
    !totalPrice
  ) {
    console.error("❌ Missing shipment details!");
    return res.status(400).json({ message: "Missing shipment details" });
  }
  // get recipient phoneNumber
  const user = await User.findById(req.user._id);
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  const phoneNumber = user.address?.phoneNumber;
  const stateOrProvinceCode = user.address?.state;
  if (!phoneNumber || !stateOrProvinceCode) {
    return res.status(400).json({ message: "Incomplete recipient address" });
  }

  // Fetch product details
  const product = await Product.findById(productId).populate(
    "user",
    "name address.phoneNumber"
  );
  if (!product) {
    res.status(404);
    throw new Error("Product not found");
  }
  if (!product.shippingDetails?.originAddress?.zip || !product.shippingDetails?.weight) {
    res.status(400);
    throw new Error("This product has no shipping details (weight / pickup address)");
  }

  const senderDetails = {
    contact: {
      personName: product.user.name,
      phoneNumber: product.user.address?.phoneNumber,
    },
    address: {
      streetLines: [
        product.shippingDetails.originAddress.street1,
        product.shippingDetails.originAddress.street2 || "",
      ],
      city: product.shippingDetails.originAddress.city,
      stateOrProvinceCode: product.shippingDetails.originAddress.state,
      postalCode: product.shippingDetails.originAddress.zip,
      countryCode: product.shippingDetails.originAddress.country,
    },
  };

  const recipientDetails = {
    contact: {
      personName: recipientName,
      phoneNumber: phoneNumber,
    },
    address: {
      streetLines: [street, nearestLandmark],
      city,
      stateOrProvinceCode: user.address.state,
      postalCode,
      countryCode: "IN",
    },
  };

  // Package details
  const packageDetails = {
    weight: {
      units: "KG",
      value: product.shippingDetails.weight,
    },
  };

  // Call FedEx Shipment service with prepared data
  try {
    const shipmentData = await createfedexshipment(
      senderDetails,
      recipientDetails,
      packageDetails,
      totalPrice
    );
    const trackingNumber =
      shipmentData.trackingNumber ||
      shipmentData.output?.transactionShipments?.[0]?.masterTrackingNumber ||
      shipmentData.output?.transactionShipments?.[0]?.pieceResponses?.[0]
        ?.trackingNumber ||
      "N/A"; // Default if tracking number not found

    const shippingLabelUrl =
      shipmentData.shippingLabelUrl ||
      shipmentData.output?.transactionShipments?.[0]?.pieceResponses?.[0]
        ?.packageDocuments?.[0]?.url ||
      "N/A"; // Default if shipping label URL not found
    res.status(200).json({
      success: true,
      data: {
        trackingNumber,
        shippingLabelUrl,
        shipmentStatus: "Pending",
        senderDetails,
        recipientDetails,
        packageDetails,
      },
    });
  } catch (error) {
    console.error("❌ FedEx Shipment Error:", error.message); // (14 Dec 2026) not FedEx's whole answer (addresses)
    res.status(500).json({
      success: false,
      message: "Failed to create FedEx shipment",
      error: error.message,
    });
  }
});
export { shipmentrates, createShipment };
