// routes/studioRoutes.js — Admin → Shop your IDENTEE → Studio (see controllers/studioController.js)
// Publish / unpublish / reject a Studio tee: the Collection maker's routes (/api/collections/designs/:id/publish …).
import express from "express";
import { protect, admin } from "../middleware/authMiddleware.js";
import rateLimit from "../middleware/rateLimit.js";
import { readStudioRefs, uploadSingleImage } from "../multer/multer.js";
import { aiTheme, copyTheme, deleteThemeTemplate, getTheme, listThemes, makePreviewLink,
  keepTheme, plainLook, publishTheme, restoreThemeVersion, saveThemeDraft, saveThemeTemplate, uploadThemeBanner } from "../controllers/shopThemeController.js";
import { bulkShopTees, listShopTees, saveShopCollections } from "../controllers/shopManageController.js";
import { listShopStyles, saveShopStyle } from "../controllers/shopStylesController.js";
import { suggestPlaces } from "../controllers/shopPlacesController.js";
import { addSizesToShopTees, changePicture, createStudioDesign, deleteStudioDesign, enlargeDesign, getStudioDesign, getStudioSetup, improvePrompt, listStudioDesigns, makeModelPhotos, makePicture, planTee, printCheck, publishStudioDesign, removeModelPhoto, studioPrintPack, updateStudioDesign } from "../controllers/studioController.js";

const router = express.Router();
const aiLimit = rateLimit({ windowMs: 60_000, max: 12, message: "Too many pictures at once — wait a minute." });

router.get("/setup", protect, admin, getStudioSetup);
router.post("/picture", protect, admin, aiLimit, readStudioRefs, makePicture);
router.post("/picture/change", protect, admin, aiLimit, changePicture);
router.post("/improve", protect, admin, aiLimit, improvePrompt);
router.post("/plan", protect, admin, aiLimit, planTee);
router.get("/designs", protect, admin, listStudioDesigns);
router.post("/designs", protect, admin, createStudioDesign);
router.get("/designs/:id", protect, admin, getStudioDesign);
router.put("/designs/:id", protect, admin, updateStudioDesign);
router.delete("/designs/:id", protect, admin, deleteStudioDesign);
router.get("/designs/:id/print-check", protect, admin, printCheck);
router.get("/designs/:id/print-pack", protect, admin, studioPrintPack);
router.post("/designs/:id/publish", protect, admin, publishStudioDesign);
router.post("/designs/:id/model-photos", protect, admin, aiLimit, makeModelPhotos);
router.delete("/designs/:id/model-photos", protect, admin, removeModelPhoto);
router.post("/designs/:id/enlarge", protect, admin, aiLimit, enlargeDesign);
// add sizes to every shop tee at once, without remaking pictures (19 Nov 2026) — { sizes: ["XS", "4XL"], dryRun }
router.post("/add-sizes", protect, admin, addSizesToShopTees);
// Manage Shop your IDENTEE (24 Nov 2026): every shop tee, many at once (take out / put back / colours / price / delete
// for good), and the collections' names, order and home page
router.get("/shop", protect, admin, listShopTees);
router.post("/shop/bulk", protect, admin, bulkShopTees);
router.put("/shop/collections", protect, admin, saveShopCollections);
// the shop's styles (25 Nov 2026): each garment used for shop tees or not, its name, wearer, order, category, colours
router.get("/shop/styles", protect, admin, listShopStyles);
router.put("/shop/styles/:key", protect, admin, saveShopStyle);
// Add a tee: the AI suggests where the design prints, from the places it fits (4 Dec 2026, controllers/shopPlacesController.js)
router.post("/shop/places", protect, admin, aiLimit, suggestPlaces);
// each collection's theme (1 Dec 2026): Admin → Shop your IDENTEE → Collection themes (controllers/shopThemeController.js)
router.get("/shop/themes", protect, admin, listThemes);
router.get("/shop/themes/:key", protect, admin, getTheme);
router.put("/shop/themes/:key", protect, admin, saveThemeDraft);
router.post("/shop/themes/:key/publish", protect, admin, publishTheme);
router.post("/shop/themes/:key/plain", protect, admin, plainLook);
router.post("/shop/themes/:key/restore", protect, admin, restoreThemeVersion);
router.post("/shop/themes/:key/copy", protect, admin, copyTheme);
router.post("/shop/themes/:key/preview-link", protect, admin, makePreviewLink);
router.post("/shop/themes/:key/keep", protect, admin, keepTheme);
router.post("/shop/themes/:key/banner", protect, admin, uploadSingleImage, uploadThemeBanner);
router.post("/shop/themes/:key/ai", protect, admin, aiLimit, aiTheme);
router.post("/shop/theme-templates", protect, admin, saveThemeTemplate);
router.delete("/shop/theme-templates/:i", protect, admin, deleteThemeTemplate);

export default router;
