import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import sharp from "sharp";
import Setting from "../models/settingModel.js";
import User from "../models/userModel.js";
import MyPicture from "../models/myPictureModel.js";
import WallPost from "../models/wallPostModel.js";
import WallLike from "../models/wallLikeModel.js";
import WallBoard from "../models/wallBoardModel.js";
import WallSave from "../models/wallSaveModel.js";
import WallFollow from "../models/wallFollowModel.js";
import WallComment from "../models/wallCommentModel.js";
import WallReport from "../models/wallReportModel.js";
import { localFilePath } from "../utils/imageStorage.js";
import { createNotification } from "./notificationController.js";
import { rememberPictures } from "./myPictureController.js";
import { WALL_LIMITS, WALL_TABS, boardKey, cleanBoardName, cleanTags, cleanText, cleanTitle, feedFilter, feedSort, pageOf, publicName, publicUser, shownComment, shownPost, sizeCheck } from "../services/wall.js";

// IDENTEE Wall (4 Dec 2026) — see services/wall.js for what it is and its rules. The admin's side (approving designs
// and comments, reports) is in wallAdminController.js.

const AUTHOR = "name profilePicture";
const isId = (v) => mongoose.isValidObjectId(v);
const fail = (res, status, message) => {
  res.status(status);
  throw new Error(message);
};
const DAY_MS = 24 * 60 * 60 * 1000;

/* ---------- the on / off switch ---------- */
// Admin → Settings → "IDENTEE Wall is open". Off: customers get "not open yet"; the team (an admin login, also "Test
// as a customer") can still use it, so it can be filled and tried on the live site before it is opened.
export const wallOpen = async () => (await Setting.findOne({ key: "general.wallOpen" }).select("value").lean())?.value === true;
export const wallGate = asyncHandler(async (req, res, next) => {
  if (req.user?.isAdmin || (await wallOpen())) return next();
  fail(res, 404, "IDENTEE Wall is not open yet.");
});

/* ---------- shared pieces ---------- */
// which of these designs the viewer has liked / saved
async function viewerFlags(userId, postIds) {
  if (!userId || !postIds.length) return { liked: new Set(), saved: new Set() };
  const [likes, saves] = await Promise.all([WallLike.find({ user: userId, post: { $in: postIds } }).select("post").lean(), WallSave.find({ user: userId, post: { $in: postIds } }).select("post").lean()]);
  return { liked: new Set(likes.map((l) => String(l.post))), saved: new Set(saves.map((s) => String(s.post))) };
}
async function shownList(posts, viewer) {
  const flags = await viewerFlags(viewer?._id, posts.map((p) => p._id));
  return posts.map((p) => shownPost(p, { liked: flags.liked.has(String(p._id)), saved: flags.saved.has(String(p._id)), mine: viewer && String(p.user?._id || p.user) === String(viewer._id) }));
}
async function pageOfPosts(filter, sort, query, viewer) {
  const { page, limit, skip } = pageOf(query);
  const [posts, total] = await Promise.all([WallPost.find(filter).sort(sort).skip(skip).limit(limit).populate("user", AUTHOR).lean(), WallPost.countDocuments(filter)]);
  return { items: await shownList(posts, viewer), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}
// an approved design by its id (404 in plain words); the owner and the team also get their own waiting / rejected ones
async function findPost(req, res, { anyState = false } = {}) {
  if (!isId(req.params.id)) fail(res, 404, "That design is not on the Wall.");
  const post = await WallPost.findById(req.params.id).populate("user", AUTHOR);
  const own = post && req.user && String(post.user?._id || post.user) === String(req.user._id);
  if (!post || (post.status !== "approved" && !(anyState && own) && !req.user?.isAdmin)) fail(res, 404, "That design is not on the Wall.");
  return post;
}
// the size of a stored picture, as it looks (a phone photo's own turn applied)
async function pictureSize(url, req) {
  try {
    const file = localFilePath(url);
    let meta;
    if (file) meta = await sharp(file).metadata();
    else {
      const r = await fetch(/^https?:/.test(url) ? url : `${req.protocol}://${req.get("host")}${url.startsWith("/") ? "" : "/"}${url}`);
      if (!r.ok) return null;
      meta = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
    }
    const turned = (meta.orientation || 1) >= 5;
    return { width: turned ? meta.height : meta.width, height: turned ? meta.width : meta.height };
  } catch {
    return null;
  }
}
// a board's count and cover, from what is saved on it now
async function refreshBoard(boardId) {
  const [count, last] = await Promise.all([WallSave.countDocuments({ board: boardId }), WallSave.findOne({ board: boardId }).sort({ createdAt: -1 }).populate("post", "image").lean()]);
  await WallBoard.updateOne({ _id: boardId }, { $set: { count, cover: last?.post?.image || "" } }, { timestamps: false });
}
/** Takes a design off the Wall for good, with everything hanging on it (its picture file stays: see wallPostModel). */
export async function removePostFully(post) {
  const boards = await WallSave.find({ post: post._id }).distinct("board");
  await Promise.all([WallLike.deleteMany({ post: post._id }), WallSave.deleteMany({ post: post._id }), WallComment.deleteMany({ post: post._id }), WallReport.deleteMany({ post: post._id })]);
  await WallPost.deleteOne({ _id: post._id });
  await Promise.all(boards.map(refreshBoard));
}
const shownBoard = (b, { has = false } = {}) => ({ id: String(b._id), name: b.name, isPublic: b.isPublic !== false, count: Math.max(0, b.count || 0), cover: b.cover || "", ...(has ? { has: true } : {}) });

/* ---------- the feed ---------- */
// @desc   The Wall: approved designs — newest, most liked, or from the people you follow; a search; one tag
// @route  GET /api/wall/posts?tab=new|liked|following&q=&tag=&page=&limit=
// @access Public (the viewer's own likes and saves are marked when logged in)
export const listPosts = asyncHandler(async (req, res) => {
  const tab = WALL_TABS.includes(req.query.tab) ? req.query.tab : "new";
  let following = null;
  if (tab === "following") {
    if (!req.user) return res.json({ items: [], total: 0, page: 1, pages: 1, tab, needLogin: true });
    following = await WallFollow.find({ follower: req.user._id }).distinct("following");
  }
  const out = await pageOfPosts(feedFilter({ q: req.query.q, tag: req.query.tag, following }), feedSort(tab), req.query, req.user);
  res.json({ ...out, tab, ...(tab === "following" ? { followingCount: following.length } : {}) });
});

// @desc   The tags most used on the Wall (the chips above the feed)
// @route  GET /api/wall/tags
// @access Public
export const listTags = asyncHandler(async (req, res) => {
  const rows = await WallPost.aggregate([{ $match: { status: "approved" } }, { $unwind: "$tags" }, { $group: { _id: "$tags", n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }, { $limit: 24 }]);
  res.json(rows.map((r) => ({ tag: r._id, count: r.n })));
});

// @desc   One design, its maker, and more like it
// @route  GET /api/wall/posts/:id
// @access Public (the owner also sees their own waiting / not-approved design)
export const getPost = asyncHandler(async (req, res) => {
  const post = await findPost(req, res, { anyState: true });
  const author = post.user;
  const authorId = author?._id || post.user;
  const [list, followers, followed, more] = await Promise.all([
    shownList([post.toObject()], req.user),
    WallFollow.countDocuments({ following: authorId }),
    req.user ? WallFollow.exists({ follower: req.user._id, following: authorId }) : null,
    WallPost.find({ status: "approved", _id: { $ne: post._id }, ...(post.tags.length ? { $or: [{ tags: { $in: post.tags } }, { user: authorId }] } : { user: authorId }) })
      .sort({ likes: -1, approvedAt: -1 })
      .limit(18)
      .populate("user", AUTHOR)
      .lean(),
  ]);
  res.json({ post: list[0], maker: { ...publicUser(author), followers, followed: Boolean(followed), you: Boolean(req.user && String(authorId) === String(req.user._id)) }, more: await shownList(more, req.user) });
});

/* ---------- posting ---------- */
// @desc   Post a design: a picture sent now (field "picture"), or one of your own pictures (`url` from My pictures)
// @route  POST /api/wall/posts   multipart or JSON: { title, about?, tags?, agree, url? }
// @access Private — it waits for the admin before others see it
export const createPost = asyncHandler(async (req, res) => {
  const title = cleanTitle(req.body.title);
  if (title.length < 3) fail(res, 400, "Give your design a title (at least 3 letters).");
  // posting says others may print it on their tee ("Put this on my tee") — the customer has to agree to that
  if (!["true", "1", "yes", "on", true].includes(req.body.agree)) fail(res, 400, "Tick the box to let others put this design on a tee.");
  let image = req.file?.path || "";
  if (!image) {
    const url = String(req.body.url || "");
    // one of this customer's own pictures only (My pictures) — never an address from somewhere else
    if (!url || !(await MyPicture.exists({ user: req.user._id, url }))) fail(res, 400, "Choose a picture to post.");
    image = url;
  }
  const since = new Date(Date.now() - DAY_MS);
  if ((await WallPost.countDocuments({ user: req.user._id, createdAt: { $gte: since } })) >= WALL_LIMITS.postsPerDay) fail(res, 429, `You can post ${WALL_LIMITS.postsPerDay} designs a day. Post more tomorrow.`);
  if (await WallPost.exists({ user: req.user._id, image, status: { $ne: "rejected" } })) fail(res, 409, "You already posted this picture.");
  const size = await pictureSize(image, req);
  const fits = sizeCheck(size?.width, size?.height);
  if (!fits.ok) fail(res, 400, fits.why);
  const post = await WallPost.create({ user: req.user._id, image, width: size.width, height: size.height, title, about: cleanText(req.body.about), tags: cleanTags(req.body.tags), status: "waiting" });
  // (it is the customer's own picture: it is in My pictures too, to put on a tee of their own)
  await rememberPictures(req.user._id, [{ url: image, kind: "photo", about: title, width: size.width, height: size.height }]);
  await createNotification({ type: "NEW_WALL_POST", title: "New design on the Wall", message: `${publicName(req.user)} posted “${title}” — it waits for your approval.`, link: "/admin/wall" });
  res.status(201).json({ post: shownPost(post.toObject(), { author: req.user, mine: true }) });
});

// @desc   Your own designs, in every state (waiting, approved, not approved with the reason)
// @route  GET /api/wall/mine
// @access Private
export const listMine = asyncHandler(async (req, res) => {
  const posts = await WallPost.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(200).lean();
  const flags = await viewerFlags(req.user._id, posts.map((p) => p._id));
  res.json(posts.map((p) => shownPost(p, { author: req.user, liked: flags.liked.has(String(p._id)), saved: flags.saved.has(String(p._id)), mine: true })));
});

// @desc   Take your own design off the Wall (it leaves everyone's boards too)
// @route  DELETE /api/wall/posts/:id
// @access Private (its owner)
export const removePost = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) fail(res, 404, "That design is not on the Wall.");
  const post = await WallPost.findOne({ _id: req.params.id, user: req.user._id });
  if (!post) fail(res, 404, "That design is not on the Wall.");
  await removePostFully(post);
  res.json({ ok: true });
});

/* ---------- likes ---------- */
// @desc   Like a design, or take the like back
// @route  POST /api/wall/posts/:id/like
// @access Private
export const toggleLike = asyncHandler(async (req, res) => {
  const post = await findPost(req, res);
  const had = await WallLike.findOneAndDelete({ user: req.user._id, post: post._id });
  if (!had) await WallLike.create({ user: req.user._id, post: post._id }).catch((err) => { if (err?.code !== 11000) throw err; }); // (two taps at once: the second is the same like)
  const likes = await WallLike.countDocuments({ post: post._id });
  await WallPost.updateOne({ _id: post._id }, { $set: { likes } }, { timestamps: false });
  res.json({ liked: !had, likes });
});

// @desc   "Put this on my tee" was pressed: the picture to put on, counted
// @route  POST /api/wall/posts/:id/make
// @access Public
export const makeFromPost = asyncHandler(async (req, res) => {
  const post = await findPost(req, res);
  await WallPost.updateOne({ _id: post._id }, { $inc: { made: 1 } }, { timestamps: false });
  res.json({ picture: { url: post.image, width: post.width, height: post.height, about: post.title, wall: String(post._id) } });
});

/* ---------- boards ---------- */
// @desc   Your boards (`?post=` marks the ones that design is saved on)
// @route  GET /api/wall/boards
// @access Private
export const listBoards = asyncHandler(async (req, res) => {
  const boards = await WallBoard.find({ user: req.user._id }).sort({ updatedAt: -1 }).lean();
  const on = isId(req.query.post) ? new Set((await WallSave.find({ user: req.user._id, post: req.query.post }).select("board").lean()).map((s) => String(s.board))) : new Set();
  res.json(boards.map((b) => shownBoard(b, { has: on.has(String(b._id)) })));
});

// @desc   A new board
// @route  POST /api/wall/boards   { name, isPublic? }
// @access Private
export const createBoard = asyncHandler(async (req, res) => {
  const name = cleanBoardName(req.body.name);
  if (name.length < 2) fail(res, 400, "Give the board a name.");
  if ((await WallBoard.countDocuments({ user: req.user._id })) >= WALL_LIMITS.boards) fail(res, 400, `You can have ${WALL_LIMITS.boards} boards. Remove one first.`);
  if (await WallBoard.exists({ user: req.user._id, key: boardKey(name) })) fail(res, 409, "You already have a board with this name.");
  const board = await WallBoard.create({ user: req.user._id, name, key: boardKey(name), isPublic: req.body.isPublic !== false && req.body.isPublic !== "false" });
  res.status(201).json(shownBoard(board));
});

async function ownBoard(req, res) {
  const board = isId(req.params.id) ? await WallBoard.findOne({ _id: req.params.id, user: req.user._id }) : null;
  if (!board) fail(res, 404, "That board is gone.");
  return board;
}

// @desc   Rename a board, or make it public / private
// @route  PUT /api/wall/boards/:id   { name?, isPublic? }
// @access Private (its owner)
export const updateBoard = asyncHandler(async (req, res) => {
  const board = await ownBoard(req, res);
  if (req.body.name != null) {
    const name = cleanBoardName(req.body.name);
    if (name.length < 2) fail(res, 400, "Give the board a name.");
    if (boardKey(name) !== board.key && (await WallBoard.exists({ user: req.user._id, key: boardKey(name) }))) fail(res, 409, "You already have a board with this name.");
    board.name = name;
    board.key = boardKey(name);
  }
  if (req.body.isPublic != null) board.isPublic = req.body.isPublic !== false && req.body.isPublic !== "false";
  await board.save();
  res.json(shownBoard(board));
});

// @desc   Remove a board (the designs on it stay on the Wall)
// @route  DELETE /api/wall/boards/:id
// @access Private (its owner)
export const removeBoard = asyncHandler(async (req, res) => {
  const board = await ownBoard(req, res);
  const posts = await WallSave.find({ board: board._id }).distinct("post");
  await WallSave.deleteMany({ board: board._id });
  await WallBoard.deleteOne({ _id: board._id });
  await Promise.all(posts.map(async (id) => WallPost.updateOne({ _id: id }, { $set: { saves: await WallSave.countDocuments({ post: id }) } }, { timestamps: false })));
  res.json({ ok: true });
});

// @desc   A board and the designs on it
// @route  GET /api/wall/boards/:id?page=
// @access Public for a public board; a private one only for its owner
export const getBoard = asyncHandler(async (req, res) => {
  const board = isId(req.params.id) ? await WallBoard.findById(req.params.id).populate("user", AUTHOR).lean() : null;
  const mine = board && req.user && String(board.user?._id) === String(req.user._id);
  if (!board || (board.isPublic === false && !mine)) fail(res, 404, "That board is gone.");
  const { page, limit, skip } = pageOf(req.query);
  const saved = await WallSave.find({ board: board._id }).sort({ createdAt: -1 }).select("post").lean();
  const ids = saved.map((s) => s.post);
  const posts = await WallPost.find({ _id: { $in: ids }, status: "approved" }).populate("user", AUTHOR).lean();
  const byId = new Map(posts.map((p) => [String(p._id), p]));
  const inOrder = ids.map((id) => byId.get(String(id))).filter(Boolean);
  res.json({ board: { ...shownBoard(board), mine: Boolean(mine), by: publicUser(board.user) }, items: await shownList(inOrder.slice(skip, skip + limit), req.user), total: inOrder.length, page, pages: Math.max(1, Math.ceil(inOrder.length / limit)) });
});

// @desc   Save a design to a board (`board`: its id — or `name`: a new board made on the spot)
// @route  POST /api/wall/posts/:id/save   { board? , name?, isPublic? }
// @access Private
export const savePost = asyncHandler(async (req, res) => {
  const post = await findPost(req, res);
  let board = isId(req.body.board) ? await WallBoard.findOne({ _id: req.body.board, user: req.user._id }) : null;
  if (!board && req.body.name != null) {
    const name = cleanBoardName(req.body.name);
    if (name.length < 2) fail(res, 400, "Give the board a name.");
    board = await WallBoard.findOne({ user: req.user._id, key: boardKey(name) });
    if (!board) {
      if ((await WallBoard.countDocuments({ user: req.user._id })) >= WALL_LIMITS.boards) fail(res, 400, `You can have ${WALL_LIMITS.boards} boards. Remove one first.`);
      board = await WallBoard.create({ user: req.user._id, name, key: boardKey(name), isPublic: req.body.isPublic !== false && req.body.isPublic !== "false" });
    }
  }
  if (!board) fail(res, 400, "Choose a board to save it to.");
  await WallSave.create({ user: req.user._id, board: board._id, post: post._id }).catch((err) => { if (err?.code !== 11000) throw err; }); // (already on it: fine)
  const saves = await WallSave.countDocuments({ post: post._id });
  await WallPost.updateOne({ _id: post._id }, { $set: { saves } }, { timestamps: false });
  await refreshBoard(board._id);
  res.status(201).json({ saved: true, saves, board: shownBoard(await WallBoard.findById(board._id).lean(), { has: true }) });
});

// @desc   Take a design off one of your boards
// @route  DELETE /api/wall/posts/:id/save/:board
// @access Private
export const unsavePost = asyncHandler(async (req, res) => {
  if (!isId(req.params.id) || !isId(req.params.board)) fail(res, 404, "That board is gone.");
  await WallSave.deleteOne({ user: req.user._id, board: req.params.board, post: req.params.id });
  const [saves, still] = await Promise.all([WallSave.countDocuments({ post: req.params.id }), WallSave.exists({ user: req.user._id, post: req.params.id })]);
  await WallPost.updateOne({ _id: req.params.id }, { $set: { saves } }, { timestamps: false });
  await refreshBoard(req.params.board);
  res.json({ saved: Boolean(still), saves });
});

/* ---------- people ---------- */
// @desc   A maker's page: their name, counts, public boards
// @route  GET /api/wall/users/:id
// @access Public
export const getMaker = asyncHandler(async (req, res) => {
  const user = isId(req.params.id) ? await User.findById(req.params.id).select(AUTHOR).lean() : null;
  if (!user) fail(res, 404, "That maker is not on the Wall.");
  const you = Boolean(req.user && String(req.user._id) === String(user._id));
  const [posts, followers, following, followed, boards] = await Promise.all([
    WallPost.countDocuments({ user: user._id, status: "approved" }),
    WallFollow.countDocuments({ following: user._id }),
    WallFollow.countDocuments({ follower: user._id }),
    req.user && !you ? WallFollow.exists({ follower: req.user._id, following: user._id }) : null,
    WallBoard.find({ user: user._id, ...(you ? {} : { isPublic: { $ne: false } }), ...(you ? {} : { count: { $gt: 0 } }) }).sort({ updatedAt: -1 }).limit(50).lean(),
  ]);
  res.json({ maker: { ...publicUser(user), posts, followers, following, followed: Boolean(followed), you }, boards: boards.map((b) => shownBoard(b)) });
});

// @desc   A maker's approved designs
// @route  GET /api/wall/users/:id/posts?page=
// @access Public
export const listMakerPosts = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) fail(res, 404, "That maker is not on the Wall.");
  res.json(await pageOfPosts(feedFilter({ user: req.params.id }), feedSort("new"), req.query, req.user));
});

// @desc   Follow a maker, or stop following
// @route  POST /api/wall/users/:id/follow
// @access Private
export const toggleFollow = asyncHandler(async (req, res) => {
  if (!isId(req.params.id) || !(await User.exists({ _id: req.params.id }))) fail(res, 404, "That maker is not on the Wall.");
  if (String(req.params.id) === String(req.user._id)) fail(res, 400, "That is you.");
  const had = await WallFollow.findOneAndDelete({ follower: req.user._id, following: req.params.id });
  if (!had) await WallFollow.create({ follower: req.user._id, following: req.params.id }).catch((err) => { if (err?.code !== 11000) throw err; });
  res.json({ followed: !had, followers: await WallFollow.countDocuments({ following: req.params.id }) });
});

/* ---------- comments ---------- */
// @desc   The comments under a design (approved ones; your own waiting ones too)
// @route  GET /api/wall/posts/:id/comments
// @access Public
export const listComments = asyncHandler(async (req, res) => {
  const post = await findPost(req, res, { anyState: true });
  const rows = await WallComment.find({ post: post._id, $or: [{ status: "approved" }, ...(req.user ? [{ status: "waiting", user: req.user._id }] : [])] }).sort({ createdAt: 1 }).limit(300).populate("user", AUTHOR).lean();
  res.json(rows.map((c) => shownComment(c, null, Boolean(req.user && String(c.user?._id) === String(req.user._id)))));
});

// @desc   Write a comment — it waits for the admin before others see it
// @route  POST /api/wall/posts/:id/comments   { text }
// @access Private
export const addComment = asyncHandler(async (req, res) => {
  const post = await findPost(req, res);
  const text = cleanText(req.body.text, WALL_LIMITS.comment);
  if (text.length < 2) fail(res, 400, "Write a few words first.");
  if ((await WallComment.countDocuments({ user: req.user._id, createdAt: { $gte: new Date(Date.now() - DAY_MS) } })) >= WALL_LIMITS.commentsPerDay) fail(res, 429, "That is a lot of comments for one day. Write more tomorrow.");
  const c = await WallComment.create({ post: post._id, user: req.user._id, text, status: "waiting" });
  res.status(201).json(shownComment(c.toObject(), req.user, true));
});

// @desc   Remove your own comment
// @route  DELETE /api/wall/comments/:id
// @access Private (its writer)
export const removeComment = asyncHandler(async (req, res) => {
  const c = isId(req.params.id) ? await WallComment.findOneAndDelete({ _id: req.params.id, user: req.user._id }) : null;
  if (!c) fail(res, 404, "That comment is gone.");
  if (c.status === "approved") await WallPost.updateOne({ _id: c.post }, { $set: { comments: await WallComment.countDocuments({ post: c.post, status: "approved" }) } }, { timestamps: false });
  await WallReport.deleteMany({ comment: c._id });
  res.json({ ok: true });
});

/* ---------- reports ---------- */
// @desc   Tell us a design (or a comment under it) is not right
// @route  POST /api/wall/posts/:id/report   { reason?, comment? }
// @access Private
export const reportPost = asyncHandler(async (req, res) => {
  const post = await findPost(req, res);
  const comment = isId(req.body.comment) ? await WallComment.exists({ _id: req.body.comment, post: post._id }) : null;
  // (the same thing reported twice by one customer is one report)
  await WallReport.updateOne({ user: req.user._id, post: post._id, comment: comment?._id || null }, { $set: { reason: cleanText(req.body.reason, WALL_LIMITS.reason), status: "new" } }, { upsert: true });
  res.status(201).json({ ok: true });
});
