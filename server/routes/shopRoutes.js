// routes/shopRoutes.js — the customer's ready-made shop
import express from "express";
import optionalAuth from "../middleware/optionalAuthMiddleware.js";
import { listShopProducts } from "../controllers/shopController.js";
import { getShopThemes, getThemePreview, shareCollection } from "../controllers/shopThemeController.js";

const router = express.Router();

router.get("/products", optionalAuth, listShopProducts);
// each collection's published theme (1 Dec 2026), and the admin's private preview link of a draft
router.get("/themes", getShopThemes);
router.get("/themes/preview/:token", getThemePreview);
router.get("/themes/share/:key", shareCollection); // the collection's share link (WhatsApp preview)

export default router;
