import express from "express";
const router = express.Router();
import {
  createShipment,
  shipmentrates,
} from "../controllers/deliveryController.js";
import { protect, admin } from "../middleware/authMiddleware.js";

// (14 Dec 2026) FedEx (old, unused by the site): admin only. Any logged-in customer could call these — rates are
// fetched with the shop's FedEx account, and a working createShipment would book shipments billed to it.
router.route("/shipmentrates").post(protect, admin, shipmentrates);
router.route("/createShipment").post(protect, admin, createShipment);

export default router;
