// IDENTEE Wall tees (4 Dec 2026): telling the maker. The owner: "If other users added their design to cart or ordered
// their design mail them like 'they added your design' or 'ordered your design' — this is for transparency … this
// motivates them." Their choices: the cart email once per customer, and never the customer's name.
// Nothing here may stop a cart or an order: every caller catches, and the email is sent after the answer.
import Customization from "../models/customizationModel.js";
import WallPost from "../models/wallPostModel.js";
import WallBuyer from "../models/wallBuyerModel.js";
import { fromAddress, isEmail, mailer } from "../utils/mailer.js";
import { siteAddress } from "../utils/siteAddress.js";
import { makerEmail, publicName } from "./wall.js";

// the address the outside world reaches this backend's pictures at (an email can't show "/uploads/…")
const backendBase = () => {
  const set = process.env.PUBLIC_BACKEND_URL?.trim().replace(/\/+$/, "");
  if (set) return set;
  return process.env.NODE_ENV === "production" ? "https://backend.identee.co.in" : `http://localhost:${process.env.PORT || 5000}`;
};
const absolute = (url) => (!url ? "" : /^https?:\/\//i.test(url) ? url : `${backendBase()}${url.startsWith("/") ? "" : "/"}${url}`);

async function mailMaker(post, event, { pieces = 1, total = 0, files = 0, ordered = true } = {}) {
  const to = String(post.user?.email || "").trim();
  if (!isEmail(to)) return false; // (a maker who signed up with a phone number has no email)
  const site = await siteAddress();
  const words = makerEmail({ event, makerName: publicName(post.user) === "IDENTEE maker" ? "" : publicName(post.user), title: post.title, pieces, total, link: `${site}/wall/d/${post._id}`, picture: absolute(post.image), files, filesLink: `${site}/wall/me?files=${post._id}`, ordered });
  await mailer().sendMail({ from: fromAddress(), to, subject: words.subject, text: words.text, html: words.html });
  return true;
}

/** (7 Dec 2026) The 4K print files a Wall tee still needs from its maker (0 = all in). */
export const filesNeeded = (post) => (Array.isArray(post?.prints) ? post.prints.filter((p) => p.wait).length : 0);

// the maker is being asked for the print files: remembered (My Wall shows the send boxes from then on)
const markAsked = (post) => WallPost.updateOne({ _id: post._id }, { $set: { filesAskedAt: post.filesAskedAt || new Date() }, $inc: { filesAsks: 1 } }, { timestamps: false });

/**
 * Ask a Wall tee's maker for its 4K print files on their own (the team's "Ask the designer" button, or the maker
 * ordered their own tee). post: with user populated (name, email). ordered: has it been ordered (the email says so
 * only then) — by default, when real orders were counted. → { sent: emailed?, files }
 */
export async function askForFiles(post, { ordered = (post?.orders || 0) > 0 } = {}) {
  const files = filesNeeded(post);
  if (!files) return { sent: false, files: 0 };
  await markAsked(post);
  const sent = await mailMaker(post, "files", { files, ordered });
  console.log(`[wall] asked for the print files of "${post.title}" (${files}) — the maker ${sent ? "was emailed" : "has no email"}`);
  return { sent, files };
}

/**
 * A Wall tee went into a customer's cart (customizationController.addDesignToCart): the maker is told the first time
 * each customer does it — never for their own tee.
 */
export async function tellCart(design, buyerId) {
  if (!design?.fromWall || design.wallSource) return;
  const post = await WallPost.findById(design.fromWall).populate("user", "name email");
  if (!post || !post.user || String(post.user._id) === String(buyerId)) return;
  try {
    // only the first time: a second Add to cart finds cartMailAt set, so the update matches nothing, the upsert tries
    // to add the same customer again and the unique index refuses it
    await WallBuyer.updateOne({ post: post._id, buyer: buyerId, cartMailAt: null }, { $set: { cartMailAt: new Date() } }, { upsert: true });
  } catch (err) {
    if (err?.code === 11000) return;
    throw err;
  }
  const after = await WallPost.findOneAndUpdate({ _id: post._id }, { $inc: { carts: 1 } }, { new: true, timestamps: false }).select("carts").lean();
  const sent = await mailMaker(post, "cart", { total: after?.carts || 0 });
  console.log(`[wall] "${post.title}" went into a cart — the maker ${sent ? "was emailed" : "has no email"}`);
}

/**
 * An order was placed (services/orderPlacement.js): for each Wall tee in it, the maker is told how many were ordered —
 * and (7 Dec 2026) asked for its 4K print files when they have not been sent yet.
 * A test order (the team trying the shop) tells nobody and counts nothing (the team can ask from the admin's Wall
 * page); a maker ordering their own tee is not counted or congratulated, only asked for the print files.
 */
export async function tellOrder(order, lines, buyerId) {
  if (order?.isTest) return;
  const ids = [...new Set((lines || []).map((l) => l.customization).filter(Boolean).map(String))];
  if (!ids.length) return;
  const designs = await Customization.find({ _id: { $in: ids }, fromWall: { $ne: null } }).select("fromWall").lean();
  if (!designs.length) return;
  const postOf = new Map(designs.map((d) => [String(d._id), String(d.fromWall)]));
  const pieces = new Map();
  for (const l of lines) {
    const post = postOf.get(String(l.customization));
    if (post) pieces.set(post, (pieces.get(post) || 0) + (Number(l.qty) || 0));
  }
  for (const [postId, n] of pieces) {
    try {
      const post = await WallPost.findById(postId).populate("user", "name email");
      if (!post || !post.user || n <= 0) continue;
      const files = filesNeeded(post);
      if (String(post.user._id) === String(buyerId)) {
        if (files) await askForFiles(post, { ordered: true });
        continue;
      }
      const after = await WallPost.findOneAndUpdate({ _id: post._id }, { $inc: { orders: n } }, { new: true, timestamps: false }).select("orders").lean();
      await WallBuyer.updateOne({ post: post._id, buyer: buyerId }, { $inc: { ordered: n } }, { upsert: true }).catch(() => {});
      if (files) await markAsked(post);
      const sent = await mailMaker(post, "order", { pieces: n, total: after?.orders || n, files });
      console.log(`[wall] "${post.title}" was ordered (${n}) in ${order.invoiceNumber || order._id} — the maker ${sent ? "was emailed" : "has no email"}${files ? ` and asked for ${files} print file${files === 1 ? "" : "s"}` : ""}`);
    } catch (err) {
      console.error("[wall] the maker could not be told about an order:", err.message);
    }
  }
}
