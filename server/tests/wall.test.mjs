// IDENTEE Wall (4 Dec 2026): its rules (services/wall.js) and the requests that matter most — the on/off switch, posting
// (it waits for the admin), who may see a design that is not approved, and the admin's approve / reject. No database:
// the models' methods are stood in for, and put back after each test.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import Setting from "../models/settingModel.js";
import MyPicture from "../models/myPictureModel.js";
import Notification from "../models/notificationModel.js";
import WallPost from "../models/wallPostModel.js";
import WallLike from "../models/wallLikeModel.js";
import WallSave from "../models/wallSaveModel.js";
import WallFollow from "../models/wallFollowModel.js";
import WallReport from "../models/wallReportModel.js";
import { UPLOADS_DIR } from "../utils/imageStorage.js";
import { WALL_LIMITS, boardKey, cleanBoardName, cleanTag, cleanTags, cleanText, cleanTitle, feedFilter, feedSort, pageOf, publicName, publicUser, searchPattern, shownComment, shownPost, sizeCheck } from "../services/wall.js";
import { createPost, getPost, toggleLike, wallGate } from "../controllers/wallController.js";
import { adminCheckPost } from "../controllers/wallAdminController.js";

/* ---------- the rules ---------- */
test("a title and the words under a design are one clean line, cut to their length", () => {
  assert.equal(cleanTitle("  Merry\n\tChristmas   tee  "), "Merry Christmas tee");
  assert.equal(cleanTitle("x".repeat(200)).length, WALL_LIMITS.title);
  assert.equal(cleanTitle(null), "");
  assert.equal(cleanText("a\u0000b  c", 4), "a b");
  assert.equal(cleanText("y".repeat(999)).length, WALL_LIMITS.about);
});

test("tags: lower case, dashes for spaces, no doubles, five at most — from a list or one typed line", () => {
  assert.equal(cleanTag("#Christmas!"), "christmas");
  assert.equal(cleanTag("  Team   Tees "), "team-tees");
  assert.equal(cleanTag("தமிழ் 2026"), "தமிழ்-2026", "any language's letters");
  assert.equal(cleanTag("!!!"), "");
  assert.ok(cleanTag("a".repeat(80)).length <= WALL_LIMITS.tag);
  assert.deepEqual(cleanTags("Christmas, team tees #red, CHRISTMAS"), ["christmas", "team-tees", "red"]);
  assert.deepEqual(cleanTags(["one", "two", "three", "four", "five", "six"]), ["one", "two", "three", "four", "five"]);
  assert.deepEqual(cleanTags(undefined), []);
});

test("a board's name: one board per name, whatever the capitals", () => {
  assert.equal(cleanBoardName("  Christmas   ideas "), "Christmas ideas");
  assert.equal(boardKey("Christmas Ideas"), boardKey(" christmas ideas"));
  assert.equal(cleanBoardName("b".repeat(90)).length, WALL_LIMITS.boardName);
});

test("everyone sees a maker's first name and picture only — never the email, the phone or the family name", () => {
  assert.equal(publicName({ name: "Vinith B" }), "Vinith");
  assert.equal(publicName({ name: "priya.sharma@example.com" }), "Priya");
  assert.equal(publicName({ name: "  " }), "IDENTEE maker");
  assert.equal(publicName({ name: "+91 98765 43210" }), "IDENTEE maker", "a phone number used as a name is not shown");
  const u = { _id: "64a000000000000000000001", name: "Asha Rao", email: "asha@example.com", phone: "+919876543210", profilePicture: "/uploads/profiles/a.jpg" };
  assert.deepEqual(publicUser(u), { id: "64a000000000000000000001", name: "Asha", picture: "/uploads/profiles/a.jpg" });
  const post = { _id: "64b000000000000000000001", user: u, image: "/uploads/wall/x.png", title: "Tiger", tags: ["tiger"], status: "waiting", reason: "", likes: 2 };
  const shown = shownPost(post, { liked: true });
  assert.equal(JSON.stringify(shown).includes("example.com"), false);
  assert.equal(JSON.stringify(shown).includes("9876543210"), false);
  assert.equal(shown.by.name, "Asha");
  assert.equal(shown.liked, true);
  assert.equal(shown.status, undefined, "others are not told its state");
  // its owner is: waiting, and why it was not approved
  assert.equal(shownPost(post, { mine: true }).status, "waiting");
  assert.equal(shownPost({ ...post, status: "rejected", reason: "A brand's logo" }, { mine: true }).reason, "A brand's logo");
  assert.equal(shownComment({ _id: "c1", text: "Nice", status: "waiting", user: u }, null, true).waiting, true);
  assert.equal(shownComment({ _id: "c1", text: "Nice", status: "approved", user: u }).waiting, undefined);
});

test("the feed asks only for approved designs; a search is a safe pattern; the tabs sort as named", () => {
  assert.deepEqual(feedFilter(), { status: "approved" });
  assert.deepEqual(feedFilter({ tag: "#Christmas" }), { status: "approved", tags: "christmas" });
  const f = feedFilter({ q: "merry (xmas" });
  assert.equal(f.status, "approved");
  assert.ok(f.$or[0].title.test("A Merry little (XMAS tee"), "the words in order, any case, brackets as typed");
  assert.equal(searchPattern("a"), null, "one letter is not a search");
  assert.doesNotThrow(() => searchPattern("[[[***"));
  assert.deepEqual(feedFilter({ following: ["u1", "u2"] }).user, { $in: ["u1", "u2"] });
  assert.deepEqual(feedFilter({ following: [] }).user, { $in: [] }, "following no one: an empty feed, not everyone's");
  assert.deepEqual(feedSort("liked"), { likes: -1, approvedAt: -1 });
  assert.deepEqual(feedSort("anything"), { approvedAt: -1, _id: -1 });
  assert.deepEqual(pageOf({ page: "3", limit: "9999" }), { page: 3, limit: WALL_LIMITS.pageMax, skip: 2 * WALL_LIMITS.pageMax });
  assert.deepEqual(pageOf({ page: "-4" }), { page: 1, limit: 24, skip: 0 });
});

test("a design must be big enough to print", () => {
  assert.equal(sizeCheck(1200, 800).ok, true);
  assert.equal(sizeCheck(300, 599).ok, false);
  assert.match(sizeCheck(300, 599).why, /small/);
  assert.equal(sizeCheck(0, 0).ok, false);
});

/* ---------- the requests ---------- */
const ME = { _id: "64a0000000000000000000aa", name: "Asha Rao", email: "asha@example.com" };
const OTHER = { _id: "64a0000000000000000000bb", name: "Ravi K" };
const ADMIN = { _id: "64a0000000000000000000cc", name: "Team", isAdmin: true };
const POST_ID = "64b0000000000000000000dd";
const fakeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  return res;
};
// runs a handler to its answer or its error
const run = (handler, req) =>
  new Promise((resolve) => {
    const res = fakeRes();
    const done = () => resolve({ status: res.statusCode, body: res.body, message: "" });
    const json = res.json;
    res.json = (b) => (json(b), done(), res);
    handler({ params: {}, query: {}, body: {}, protocol: "http", get: () => "localhost:5000", ...req }, res, (err) => resolve({ status: res.statusCode === 200 && err ? 500 : res.statusCode, body: null, message: err?.message || "", passed: !err }));
  });
// stands in for model methods during one test
function swap(t, model, methods) {
  const was = Object.fromEntries(Object.keys(methods).map((k) => [k, model[k]]));
  Object.assign(model, methods);
  t.after(() => Object.assign(model, was));
}
const setting = (value) => ({ findOne: () => ({ select: () => ({ lean: async () => (value == null ? null : { value }) }) }) });

test("the Wall's switch: closed to customers and visitors, open to the team; open to everyone once switched on", async (t) => {
  swap(t, Setting, setting(false));
  const closed = await run(wallGate, { user: ME });
  assert.equal(closed.status, 404);
  assert.match(closed.message, /not open yet/);
  assert.equal((await run(wallGate, { user: null })).status, 404);
  assert.equal((await run(wallGate, { user: ADMIN })).passed, true, "the team can fill and try it first");
  Object.assign(Setting, setting(true));
  assert.equal((await run(wallGate, { user: null })).passed, true);
  Object.assign(Setting, setting(null));
  assert.equal((await run(wallGate, { user: ME })).status, 404, "never switched: closed");
});

test("posting: a title, the tick, a big enough picture — then it waits for the admin, who is told", async (t) => {
  const dir = path.join(UPLOADS_DIR, "wall");
  fs.mkdirSync(dir, { recursive: true });
  const big = `wall-test-${process.pid}-big.png`;
  const small = `wall-test-${process.pid}-small.png`;
  await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#cc2233" } }).png().toFile(path.join(dir, big));
  await sharp({ create: { width: 300, height: 300, channels: 3, background: "#cc2233" } }).png().toFile(path.join(dir, small));
  t.after(() => [big, small].forEach((f) => fs.rmSync(path.join(dir, f), { force: true })));
  const made = [];
  const told = [];
  swap(t, WallPost, {
    countDocuments: async () => 0,
    exists: async () => null,
    create: async (row) => {
      made.push(row);
      return { ...row, _id: POST_ID, toObject: () => ({ ...row, _id: POST_ID, createdAt: new Date() }) };
    },
  });
  swap(t, MyPicture, { exists: async (q) => (q.url === "/uploads/designs/mine.png" ? { _id: "p" } : null), updateOne: async () => ({}), find: () => ({ sort: () => ({ skip: () => ({ select: () => ({ lean: async () => [] }) }) }) }) });
  swap(t, Notification, { create: async (row) => told.push(row) });
  const post = (body, file) => run(createPost, { user: ME, body, ...(file ? { file: { path: `/uploads/wall/${file}` } } : {}) });

  assert.match((await post({ title: "ab", agree: "true" }, big)).message, /title/);
  assert.match((await post({ title: "Red tiger" }, big)).message, /Tick the box/);
  assert.match((await post({ title: "Red tiger", agree: "true" })).message, /Choose a picture/);
  assert.match((await post({ title: "Red tiger", agree: "true", url: "/uploads/designs/someone-elses.png" })).message, /Choose a picture/, "only the customer's own pictures");
  const tooSmall = await post({ title: "Red tiger", agree: "true" }, small);
  assert.equal(tooSmall.status, 400);
  assert.match(tooSmall.message, /small \(300 px\)/);
  assert.equal(made.length, 0);

  const ok = await post({ title: "  Red   tiger ", about: "Drawn by hand", tags: "Tiger, #Red, tiger", agree: "true" }, big);
  assert.equal(ok.status, 201, ok.message);
  assert.deepEqual({ title: made[0].title, tags: made[0].tags, status: made[0].status, width: made[0].width, height: made[0].height }, { title: "Red tiger", tags: ["tiger", "red"], status: "waiting", width: 1200, height: 900 });
  assert.equal(ok.body.post.status, "waiting");
  assert.equal(ok.body.post.by.name, "Asha");
  assert.equal(told[0].type, "NEW_WALL_POST");
  assert.equal(told[0].link, "/admin/wall");
  assert.equal(told[0].message.includes("example.com"), false);

  // ten a day; and not the same picture twice
  Object.assign(WallPost, { countDocuments: async () => WALL_LIMITS.postsPerDay });
  const over = await post({ title: "One more", agree: "true" }, big);
  assert.equal(over.status, 429);
  Object.assign(WallPost, { countDocuments: async () => 1, exists: async () => ({ _id: "x" }) });
  assert.equal((await post({ title: "Again", agree: "true" }, big)).status, 409);
});

test("a design that is not approved is seen by its owner and the team only; a like needs an approved design", async (t) => {
  const doc = (status, user = ME) => ({ _id: POST_ID, user, status, tags: [], image: "/uploads/wall/x.png", title: "Tiger", toObject() { return { ...this }; } });
  let current = doc("waiting");
  swap(t, WallPost, { findById: () => ({ populate: async () => current }), find: () => ({ sort: () => ({ limit: () => ({ populate: () => ({ lean: async () => [] }) }) }) }), updateOne: async () => ({}) });
  swap(t, WallFollow, { countDocuments: async () => 3, exists: async () => null });
  let likes = [];
  swap(t, WallLike, { find: () => ({ select: () => ({ lean: async () => likes.map((u) => ({ post: POST_ID, user: u })) }) }), findOneAndDelete: async ({ user }) => (likes.includes(String(user)) ? ((likes = likes.filter((u) => u !== String(user))), {}) : null), create: async ({ user }) => likes.push(String(user)), countDocuments: async () => likes.length });
  swap(t, WallSave, { find: () => ({ select: () => ({ lean: async () => [] }) }) });

  const see = (user) => run(getPost, { user, params: { id: POST_ID } });
  assert.equal((await see(OTHER)).status, 404);
  assert.equal((await see(null)).status, 404);
  const own = await see(ME);
  assert.equal(own.status, 200, own.message);
  assert.equal(own.body.post.status, "waiting");
  assert.equal(own.body.maker.you, true);
  assert.equal((await see(ADMIN)).status, 200);
  assert.equal((await run(getPost, { user: ME, params: { id: "not-an-id" } })).status, 404);
  assert.equal((await run(toggleLike, { user: OTHER, params: { id: POST_ID } })).status, 404, "nobody likes a design that is not on the Wall");

  current = doc("approved");
  const open = await see(OTHER);
  assert.equal(open.status, 200);
  assert.equal(open.body.post.status, undefined);
  assert.deepEqual({ followers: open.body.maker.followers, you: open.body.maker.you, name: open.body.maker.name }, { followers: 3, you: false, name: "Asha" });
  const liked = await run(toggleLike, { user: OTHER, params: { id: POST_ID } });
  assert.deepEqual(liked.body, { liked: true, likes: 1 });
  assert.deepEqual((await run(toggleLike, { user: OTHER, params: { id: POST_ID } })).body, { liked: false, likes: 0 }, "a second tap takes it back");
});

test("the admin approves, or says why not — and an approved design can be taken down again", async (t) => {
  const saved = [];
  const doc = { _id: POST_ID, user: ME, status: "waiting", reason: "", approvedAt: null, tags: [], title: "Tiger", image: "/uploads/wall/x.png", save: async function () { saved.push({ status: this.status, reason: this.reason }); }, toObject() { return { ...this }; } };
  swap(t, WallPost, { findById: () => ({ populate: async () => doc }) });
  const cleared = [];
  swap(t, WallReport, { updateMany: async (q) => cleared.push(q) });
  const check = (body) => run(adminCheckPost, { user: ADMIN, params: { id: POST_ID }, body });

  assert.equal((await check({ action: "reject", reason: "no" })).status, 400, "a reason the customer can read");
  assert.equal((await check({ action: "maybe" })).status, 400);
  const yes = await check({ action: "approve" });
  assert.equal(yes.status, 200, yes.message);
  assert.equal(doc.status, "approved");
  assert.ok(doc.approvedAt instanceof Date);
  assert.equal(String(doc.checkedBy), ADMIN._id);
  assert.equal(yes.body.post.by.contact, "asha@example.com", "the admin sees who posted");
  const first = doc.approvedAt;
  const down = await check({ action: "reject", reason: "It shows a brand's logo" });
  assert.equal(down.status, 200);
  assert.deepEqual(saved.at(-1), { status: "rejected", reason: "It shows a brand's logo" });
  await check({ action: "approve" });
  assert.equal(doc.approvedAt, first, "approved again: it keeps its first place in the feed");
  assert.equal(doc.reason, "");
  assert.equal(cleared.length, 3, "what was reported about it is dealt with each time");
});

test("names in other scripts keep their vowel signs", () => {
  assert.equal(publicName({ name: "தமிழ் செல்வன்" }), "தமிழ்");
  assert.equal(publicName({ name: "प्रिया शर्मा" }), "प्रिया");
});
