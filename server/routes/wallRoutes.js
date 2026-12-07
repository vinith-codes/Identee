import express from "express";
import { protect, admin } from "../middleware/authMiddleware.js";
import optionalAuth from "../middleware/optionalAuthMiddleware.js";
import rateLimit from "../middleware/rateLimit.js";
import { readWallFile } from "../multer/multer.js";
import { addComment, createBoard, getBoard, getMaker, getPost, listBoards, listComments, listMakerPosts, listMine, listPosts, listTags, removeBoard, removeComment, removePost, reportPost, savePost, toggleFollow, toggleLike, unsavePost, updateBoard, wallGate } from "../controllers/wallController.js";
import { checkDesign, copyTee, createTeePost, sendTeeFiles, uploadWallFile } from "../controllers/wallTeeController.js";
import { adminCheckComment, adminCheckPost, adminClearReport, adminListComments, adminListPosts, adminListReports, adminRemovePost, adminAskFiles, wallCounts } from "../controllers/wallAdminController.js";

// IDENTEE Wall (4 Dec 2026): customers post designs; everyone browses, likes, saves to boards, follows, comments —
// see services/wall.js. Looking needs no login; doing anything does. Until the Wall is opened in Settings only the
// team gets in (wallGate).
const router = express.Router();
const SLOW = "Slow down a little — try again in a minute.";
const mine = (req) => req.user?._id;
const perMinute = (max) => rateLimit({ windowMs: 60_000, max, key: mine, message: SLOW });

// the admin's side (works whether the Wall is open or not)
router.get("/admin/counts", protect, admin, wallCounts);
router.get("/admin/posts", protect, admin, adminListPosts);
router.put("/admin/posts/:id", protect, admin, adminCheckPost);
router.delete("/admin/posts/:id", protect, admin, adminRemovePost);
router.post("/admin/posts/:id/ask-files", protect, admin, perMinute(10), adminAskFiles); // (7 Dec 2026) ask the maker for the 4K print files
router.get("/admin/comments", protect, admin, adminListComments);
router.put("/admin/comments/:id", protect, admin, adminCheckComment);
router.get("/admin/reports", protect, admin, adminListReports);
router.put("/admin/reports", protect, admin, adminClearReport);

// looking
router.get("/posts", optionalAuth, wallGate, listPosts);
router.get("/tags", optionalAuth, wallGate, listTags);
router.get("/users/:id", optionalAuth, wallGate, getMaker);
router.get("/users/:id/posts", optionalAuth, wallGate, listMakerPosts);

// your own
router.get("/mine", protect, wallGate, listMine);
router.get("/boards", protect, wallGate, listBoards);
router.post("/boards", protect, wallGate, perMinute(20), createBoard);
router.get("/boards/:id", optionalAuth, wallGate, getBoard);
router.put("/boards/:id", protect, wallGate, perMinute(30), updateBoard);
router.delete("/boards/:id", protect, wallGate, removeBoard);

// a design
// (4 Dec 2026) a tee: its files first (4K print files, pictures of the tee), then the post itself
router.post("/files", protect, wallGate, perMinute(30), readWallFile, uploadWallFile);
router.get("/designs/:id", protect, wallGate, perMinute(30), checkDesign);
router.post("/posts", protect, wallGate, perMinute(6), createTeePost);
router.post("/posts/:id/files", protect, wallGate, perMinute(20), sendTeeFiles); // (7 Dec 2026) the maker sends the 4K print files after an order
router.get("/posts/:id", optionalAuth, wallGate, getPost);
router.delete("/posts/:id", protect, wallGate, removePost);
router.post("/posts/:id/like", protect, wallGate, perMinute(90), toggleLike);
router.post("/posts/:id/copy", protect, wallGate, perMinute(30), copyTee); // Add to cart / Buy now: the buyer's own copy
router.post("/posts/:id/save", protect, wallGate, perMinute(60), savePost);
router.delete("/posts/:id/save/:board", protect, wallGate, unsavePost);
router.get("/posts/:id/comments", optionalAuth, wallGate, listComments);
router.post("/posts/:id/comments", protect, wallGate, perMinute(10), addComment);
router.post("/posts/:id/report", protect, wallGate, perMinute(10), reportPost);
router.delete("/comments/:id", protect, wallGate, removeComment);
router.post("/users/:id/follow", protect, wallGate, perMinute(60), toggleFollow);

export default router;
