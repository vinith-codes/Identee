import express from "express";
import {
  getSalesData,
  getRevenueData,
  getLatestOrders,
  getTotalOrders,
  getTopCustomers,
} from "../controllers/dashboardController.js";
import { protect, admin } from "../middleware/authMiddleware.js";

const router = express.Router();

// (14 Dec 2026) admin only: the latest orders and top customers carry customers' names, and the shop's takings are
// the owner's (the owner: sellers don't see customers' data — the same as /api/orders)
router.get("/orders", protect, admin, getLatestOrders);
router.get("/revenue", protect, admin, getRevenueData);
router.get("/sales", protect, admin, getSalesData);
router.get("/getTotalOrders", protect, admin, getTotalOrders);
router.get("/top-customers", protect, admin, getTopCustomers);


export default router;
