// routes/aiRoutes.js — the Design Room's AI design maker (see controllers/aiController.js)
import express from "express";
import { listIdeas, makeAssist, makeConcepts, makeDevelop, makeMatch, makeTryOn, makeWorn, setIdea } from "../controllers/assistantController.js";
import { listHelp, requestHelp, setHelpStatus } from "../controllers/designHelpController.js";
import { dropPrintPicture, getAiAdmin, getAiRequests, getAiStatus, makeAiDesign, makeBackgroundRemoval, makeChat, makeEdit, makeImprovedIdea, makePhotoPlan, makePrintPicture, makeSlogans, saveAiAdmin } from "../controllers/aiController.js";
import { protect, admin, adminOnly, adminOrSeller } from "../middleware/authMiddleware.js";
import { addTrend, dropTrend, getAllTrends, getTrends, saveTrend, uploadTrendPicture } from "../controllers/trendController.js";
import { uploadDesignFile } from "../multer/multer.js";
import optionalAuth from "../middleware/optionalAuthMiddleware.js";
import rateLimit from "../middleware/rateLimit.js";

const router = express.Router();

router.get("/status", optionalAuth, getAiStatus);
// "Trending now" (23 Nov 2026): the trends a photo can be redrawn in (controllers/trendController.js)
router.get("/trends", getTrends);
router.get("/trends/all", protect, adminOrSeller, getAllTrends);
router.post("/trends/picture", protect, adminOnly, uploadDesignFile, uploadTrendPicture);
router.post("/trends", protect, adminOnly, addTrend);
router.put("/trends/:id", protect, adminOnly, saveTrend);
router.delete("/trends/:id", protect, adminOnly, dropTrend);
// each request costs money: on top of the per-customer daily limit, no more than 6 a minute from one address
router.post("/design", protect, rateLimit({ windowMs: 60_000, max: 6, message: "Slow down a little — try again in a minute." }), makeAiDesign);
// (14 Dec 2026) The three free text helpers below need no login (the page sends none, and "Improve my idea" is free
// for every visitor), but each call is paid to Google: on top of the per-minute limits they share a daily ceiling per
// address and one for all visitors together, so a script rotating addresses can't run them all day. They now also
// stop at Google's monthly cap and are counted in the admin's figures (controllers/aiController.js textHelperCost).
const DAY_MS = 24 * 3600 * 1000;
const textHelpersPerAddress = rateLimit({ windowMs: DAY_MS, max: 150, message: "That’s a lot for one day — try again tomorrow, or use your own words." });
const textHelpersEveryone = rateLimit({ windowMs: DAY_MS, max: 1500, key: () => "all visitors", message: "The writing helper is resting for today — your own words work fine too." });
// slogans cost almost nothing, so no login — but no more than 20 a minute from one address
router.post("/slogans", rateLimit({ windowMs: 60_000, max: 20, message: "Slow down a little — try again in a minute." }), textHelpersPerAddress, textHelpersEveryone, makeSlogans);
// "Improve my idea" (text only, almost free): 20 a minute
router.post("/improve", rateLimit({ windowMs: 60_000, max: 20, message: "Slow down a little — try again in a minute." }), textHelpersPerAddress, textHelpersEveryone, makeImprovedIdea);
// editing the tee by chat: same idea, 30 a minute
router.post("/edit", rateLimit({ windowMs: 60_000, max: 30, message: "Slow down a little — try again in a minute." }), textHelpersPerAddress, textHelpersEveryone, makeEdit);
// the smart Assistant (23 Oct 2026): every typed message, no login needed and no daily limit for now (the owner's
// decision) — only a guard against automated flooding: 30 a minute from one address
router.post("/chat", optionalAuth, rateLimit({ windowMs: 60_000, max: 30, message: "Slow down a little — try again in a minute." }), makeChat);
// Assistant v2 (7 Nov 2026, docs/ASSISTANT_V2_PLAN.md): the brain answers with steps; concept sheets; developing a concept into artwork
router.post("/assist", protect, rateLimit({ windowMs: 60_000, max: 30, message: "Slow down a little — try again in a minute." }), makeAssist);
router.post("/concepts", protect, rateLimit({ windowMs: 60_000, max: 6, message: "Slow down a little — try again in a minute." }), makeConcepts);
router.post("/develop", protect, rateLimit({ windowMs: 60_000, max: 6, message: "Slow down a little — try again in a minute." }), makeDevelop);
// round 5 (8 Nov 2026): a matching piece from the tee's own picture; a photo of the finished tee worn
router.post("/match", protect, rateLimit({ windowMs: 60_000, max: 6, message: "Slow down a little — try again in a minute." }), makeMatch);
// (17 Nov 2026) one photo per printed side: a press asks up to 4 times (front, back, left, right) — 12 a minute, so a
// second press or a retry is not refused; the day's 10 pictures still limit what is made
router.post("/worn", protect, rateLimit({ windowMs: 60_000, max: 12, message: "Slow down a little — try again in a minute." }), makeWorn);
// round 6 (8 Nov 2026): "Ask the IDENTEE team to finish it" — the customer's request, and the admin's list
router.post("/help", protect, rateLimit({ windowMs: 60_000, max: 5, message: "Slow down a little — try again in a minute." }), requestHelp);
// (14 Dec 2026) admins only: each request carries the customer's name, phone and email (sellers don't see customers'
// details — the owner's rule; the Help requests page is an admin page)
router.get("/help", protect, admin, listHelp);
// round 7 (8 Nov 2026): the customer's own photo wearing the tee; Browse ideas (featured concept sheets)
router.post("/tryon", protect, rateLimit({ windowMs: 60_000, max: 12, message: "Slow down a little — try again in a minute." }), makeTryOn);
router.get("/ideas", listIdeas);
router.put("/ideas/:id", protect, adminOnly, setIdea);
router.put("/help/:id", protect, admin, setHelpStatus);
// a photo sent in the chat: what the customer wants made from it (the text AI reads the photo; almost free)
router.post("/photo-plan", protect, rateLimit({ windowMs: 60_000, max: 20, message: "Slow down a little — try again in a minute." }), makePhotoPlan);
// "Remove the background" of a photo: done on this server (free — not an AI service, not a daily request)
router.post("/remove-background", protect, rateLimit({ windowMs: 60_000, max: 10, message: "Slow down a little — try again in a minute." }), makeBackgroundRemoval);
// (14 Dec 2026) admins only: the AI figures hold customers' names, emails, phone numbers and every prompt, and any
// seller's login could read them here (the AI settings page itself is an admin page)
router.get("/admin", protect, admin, getAiAdmin);
router.get("/admin/requests", protect, admin, getAiRequests);
router.put("/admin", protect, adminOnly, saveAiAdmin);
// admin, from an order's print-files window: a large copy of an ordered picture for printing (costs about 3× a normal picture)
router.post("/admin/print-picture", protect, adminOnly, makePrintPicture);
router.delete("/admin/print-picture", protect, adminOnly, dropPrintPicture);

export default router;
