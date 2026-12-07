import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import WallPost from "../models/wallPostModel.js";
import WallComment from "../models/wallCommentModel.js";
import WallReport from "../models/wallReportModel.js";
import { POST_STATES, WALL_LIMITS, cleanText, pageOf, publicName, teeSides } from "../services/wall.js";
import { removePostFully } from "./wallController.js";
import { askForFiles, filesNeeded } from "../services/wallSales.js";

// IDENTEE Wall, the admin's side (4 Dec 2026): a design or a comment is shown to customers only after it is approved
// here; what customers report comes here too. The admin sees who posted (name, email or phone) — customers never do.

const isId = (v) => mongoose.isValidObjectId(v);
const fail = (res, status, message) => {
  res.status(status);
  throw new Error(message);
};
const WHO = "name email phone profilePicture";
const who = (u) => (u ? { id: String(u._id), name: u.name || "", shown: publicName(u), contact: u.email || u.phone || "" } : { id: "", name: "(account removed)", shown: "IDENTEE maker", contact: "" });
const adminPost = (p) => ({ id: String(p._id), image: p.image, width: p.width, height: p.height, title: p.title, about: p.about, tags: p.tags || [], status: p.status, reason: p.reason || "", likes: p.likes || 0, saves: p.saves || 0, comments: p.comments || 0, made: p.made || 0, postedAt: p.createdAt, approvedAt: p.approvedAt, by: who(p.user),
  // (4 Dec 2026) a tee: its pictures, its style and colour, and the 4K print files the maker sent (the team only); an
  // older picture post is shown on the Wall to nobody — the admin can remove it
  kind: p.kind || "picture", from: p.from || "", garmentType: p.garmentType || "", color: p.color || "", sides: teeSides(p.mockups), prints: (p.prints || []).map((x) => ({ side: x.side, position: x.position, place: x.place || "", url: x.url || "", width: x.width, height: x.height, sent: Boolean(x.sent), ...(x.wait ? { wait: x.wait } : {}), ...(x.wait === "bigger" && x.pic ? { pic: x.pic } : {}) })), carts: p.carts || 0, orders: p.orders || 0,
  // (7 Dec 2026) the 4K print files are asked for when the tee is first ordered: when we asked, how often, when they came
  filesAskedAt: p.filesAskedAt || null, filesAsks: p.filesAsks || 0, filesInAt: p.filesInAt || null });
const approvedComments = (post) => WallComment.countDocuments({ post, status: "approved" });

// @desc   How much is waiting (the numbers on the page's tabs)
// @route  GET /api/wall/admin/counts
// @access Admin
export const wallCounts = asyncHandler(async (req, res) => {
  const [waiting, approved, rejected, comments, reports] = await Promise.all([WallPost.countDocuments({ status: "waiting" }), WallPost.countDocuments({ status: "approved" }), WallPost.countDocuments({ status: "rejected" }), WallComment.countDocuments({ status: "waiting" }), WallReport.countDocuments({ status: "new" })]);
  res.json({ waiting, approved, rejected, comments, reports });
});

// @desc   Designs by state — the waiting ones oldest first (first come, first checked), the others newest first
// @route  GET /api/wall/admin/posts?status=waiting|approved|rejected&page=
// @access Admin
export const adminListPosts = asyncHandler(async (req, res) => {
  const status = POST_STATES.includes(req.query.status) ? req.query.status : "waiting";
  const { page, limit, skip } = pageOf(req.query, { limit: 24 });
  const [posts, total] = await Promise.all([WallPost.find({ status }).sort(status === "waiting" ? { createdAt: 1 } : { updatedAt: -1 }).skip(skip).limit(limit).populate("user", WHO).lean(), WallPost.countDocuments({ status })]);
  res.json({ items: posts.map(adminPost), total, page, pages: Math.max(1, Math.ceil(total / limit)), status });
});

// @desc   Approve a design, or not (with a reason the customer reads) — also takes an approved design down again
// @route  PUT /api/wall/admin/posts/:id   { action: "approve" | "reject", reason? }
// @access Admin
export const adminCheckPost = asyncHandler(async (req, res) => {
  const post = isId(req.params.id) ? await WallPost.findById(req.params.id).populate("user", WHO) : null;
  if (!post) fail(res, 404, "That design is gone.");
  if (req.body.action === "approve") {
    if (post.kind !== "tee") fail(res, 400, "This is an older picture post. The Wall now shows only tees, so it can't be approved — remove it.");
    post.status = "approved";
    post.reason = "";
    post.approvedAt = post.approvedAt || new Date();
  } else if (req.body.action === "reject") {
    const reason = cleanText(req.body.reason, WALL_LIMITS.reason);
    if (reason.length < 3) fail(res, 400, "Say in a few words why — the customer reads it.");
    post.status = "rejected";
    post.reason = reason;
  } else fail(res, 400, "Approve or reject.");
  post.checkedBy = req.user._id;
  await post.save();
  // (what was reported about it is dealt with either way)
  await WallReport.updateMany({ post: post._id, comment: null, status: "new" }, { $set: { status: "done" } });
  res.json({ ok: true, post: adminPost(post.toObject()) });
});

// @desc   (7 Dec 2026) Ask the tee's maker for its 4K print files now (again): an order waits for them, or a test
// @route  POST /api/wall/admin/posts/:id/ask-files
// @access Admin
export const adminAskFiles = asyncHandler(async (req, res) => {
  const post = isId(req.params.id) ? await WallPost.findById(req.params.id).populate("user", WHO) : null;
  if (!post) fail(res, 404, "That design is gone.");
  if (post.kind !== "tee" || !filesNeeded(post)) fail(res, 400, "This tee has all its print files.");
  if (!post.user) fail(res, 400, "The maker's account was removed, so nobody can be asked.");
  const { sent, files } = await askForFiles(post);
  const fresh = await WallPost.findById(post._id).populate("user", WHO).lean();
  res.json({ ok: true, sent, files, post: adminPost(fresh), message: sent ? `Asked ${publicName(post.user)} by email for ${files === 1 ? "the print file" : `${files} print files`}.` : `${publicName(post.user)} has no email address${post.user.phone ? ` — call or message them on ${post.user.phone}` : ""}. Their My Wall page now shows the boxes to send the files.` });
});

// @desc   Remove a design for good (with its likes, saves and comments)
// @route  DELETE /api/wall/admin/posts/:id
// @access Admin
export const adminRemovePost = asyncHandler(async (req, res) => {
  const post = isId(req.params.id) ? await WallPost.findById(req.params.id) : null;
  if (!post) fail(res, 404, "That design is gone.");
  await removePostFully(post);
  res.json({ ok: true });
});

// @desc   Comments by state (the waiting ones oldest first), each with its design
// @route  GET /api/wall/admin/comments?status=waiting|approved|rejected&page=
// @access Admin
export const adminListComments = asyncHandler(async (req, res) => {
  const status = POST_STATES.includes(req.query.status) ? req.query.status : "waiting";
  const { page, limit, skip } = pageOf(req.query, { limit: 30 });
  const [rows, total] = await Promise.all([WallComment.find({ status }).sort(status === "waiting" ? { createdAt: 1 } : { updatedAt: -1 }).skip(skip).limit(limit).populate("user", WHO).populate("post", "title image").lean(), WallComment.countDocuments({ status })]);
  res.json({ items: rows.map((c) => ({ id: String(c._id), text: c.text, status: c.status, at: c.createdAt, by: who(c.user), post: c.post ? { id: String(c.post._id), title: c.post.title, image: c.post.image } : null })), total, page, pages: Math.max(1, Math.ceil(total / limit)), status });
});

// @desc   Approve a comment, or not
// @route  PUT /api/wall/admin/comments/:id   { action: "approve" | "reject" }
// @access Admin
export const adminCheckComment = asyncHandler(async (req, res) => {
  const c = isId(req.params.id) ? await WallComment.findById(req.params.id) : null;
  if (!c) fail(res, 404, "That comment is gone.");
  if (!["approve", "reject"].includes(req.body.action)) fail(res, 400, "Approve or reject.");
  c.status = req.body.action === "approve" ? "approved" : "rejected";
  await c.save();
  await WallPost.updateOne({ _id: c.post }, { $set: { comments: await approvedComments(c.post) } }, { timestamps: false });
  await WallReport.updateMany({ comment: c._id, status: "new" }, { $set: { status: "done" } });
  res.json({ ok: true, status: c.status });
});

// @desc   What customers reported: each design or comment once, with how many reported it and why
// @route  GET /api/wall/admin/reports
// @access Admin
export const adminListReports = asyncHandler(async (req, res) => {
  const rows = await WallReport.find({ status: "new" }).sort({ createdAt: 1 }).limit(300).populate("user", WHO).populate({ path: "post", select: "title image status user", populate: { path: "user", select: WHO } }).populate({ path: "comment", select: "text status user", populate: { path: "user", select: WHO } }).lean();
  const byThing = new Map();
  for (const r of rows) {
    if (!r.post) continue;
    const key = `${r.post._id}:${r.comment?._id || ""}`;
    const thing = byThing.get(key) || { key, post: { id: String(r.post._id), title: r.post.title, image: r.post.image, status: r.post.status, by: who(r.post.user) }, comment: r.comment ? { id: String(r.comment._id), text: r.comment.text, status: r.comment.status, by: who(r.comment.user) } : null, count: 0, reasons: [], first: r.createdAt };
    thing.count++;
    if (r.reason && !thing.reasons.includes(r.reason) && thing.reasons.length < 5) thing.reasons.push(r.reason);
    byThing.set(key, thing);
  }
  res.json([...byThing.values()]);
});

// @desc   A report is looked at and nothing is wrong: clear it (taking the thing down is "reject" on the design or comment)
// @route  PUT /api/wall/admin/reports   { post, comment? }
// @access Admin
export const adminClearReport = asyncHandler(async (req, res) => {
  if (!isId(req.body.post)) fail(res, 400, "Which report?");
  await WallReport.updateMany({ post: req.body.post, comment: isId(req.body.comment) ? req.body.comment : null, status: "new" }, { $set: { status: "done" } });
  res.json({ ok: true });
});
