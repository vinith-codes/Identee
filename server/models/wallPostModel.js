import mongoose from "mongoose";

// IDENTEE Wall (4 Dec 2026): a design a customer posted for everyone to see — shown to others only once the admin has
// approved it. The counts (likes, saves, comments) are kept on the design so the feed needs one query; the likes, saves
// and comments themselves are in their own collections (wallLikeModel, wallSaveModel, wallCommentModel).
const wallPostSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // one of our own stored pictures ("/uploads/wall/…"). The file is never deleted with the design: someone may have
    // put it on a tee they saved or ordered ("Put this on my tee").
    image: { type: String, required: true },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
    title: { type: String, required: true, maxlength: 80 },
    about: { type: String, default: "", maxlength: 300 },
    tags: { type: [String], default: [] },
    status: { type: String, enum: ["waiting", "approved", "rejected"], default: "waiting" },
    reason: { type: String, default: "", maxlength: 200 }, // why it was not approved (the customer reads it)
    approvedAt: { type: Date, default: null },
    checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    likes: { type: Number, default: 0 },
    saves: { type: Number, default: 0 },
    comments: { type: Number, default: 0 }, // approved comments
    made: { type: Number, default: 0 }, // times "Put this on my tee" was pressed (picture posts, before 4 Dec 2026)

    // (4 Dec 2026, the owner: "the uploaders can only upload the mock t-shirts with their designs … for other users only
    // the t-shirt mock up … they can only change the sizes and they can order or add to cart") a TEE: the maker's finished
    // tee. Everyone sees only its pictures (mockups); the print files (4K, sent by the maker) go only to the IDENTEE team.
    // Only tee posts show on the Wall; the older picture posts ("picture") stay hidden.
    kind: { type: String, enum: ["picture", "tee"], default: "picture" },
    from: { type: String, enum: ["design", "own"] }, // posted from My designs, or the maker's own tee pictures + print files
    source: { type: mongoose.Schema.Types.ObjectId, ref: "Customization", default: undefined }, // the My designs design it came from
    // the post's own locked copy of the tee (garment, colour, print places, the 4K print files): every buyer's tee is a
    // copy of it. It is hidden from the maker's My designs and can't be changed.
    design: { type: mongoose.Schema.Types.ObjectId, ref: "Customization", default: undefined },
    garmentType: { type: String },
    color: { type: String },
    mockups: {
      type: new mongoose.Schema({ front: String, back: String, left: String, right: String }, { _id: false }),
      default: undefined,
    },
    // the print files (admin only — never shown to customers)
    // (7 Dec 2026, the owner: "don't ask [4K] … ask only the t-shirt mockup. When any user ordered the t-shirt we'll get
    // the 4k picture") a print the maker has not sent yet: wait = "own" (their own tee: nothing to print until it comes)
    // or "bigger" (a My designs picture under 4K: it can print from the small picture, or the admin's enlarger, if
    // needed); index = the picture's place in the tee's elements. Asked for when the tee is first ordered.
    prints: {
      type: [new mongoose.Schema({ side: String, position: String, url: String, width: Number, height: Number, sent: Boolean, index: Number, wait: { type: String, enum: ["own", "bigger"] }, place: String, pic: String }, { _id: false })],
      default: undefined,
    },
    filesAskedAt: { type: Date, default: null }, // the maker was first asked for the 4K print files (an order, or the admin)
    filesAsks: { type: Number, default: 0 }, // emails asking for them, so far
    filesInAt: { type: Date, default: null }, // the last missing print file arrived
    carts: { type: Number, default: 0 }, // people who added it to their cart (each counted once)
    orders: { type: Number, default: 0 }, // tees ordered (test orders not counted)
  },
  { timestamps: true },
);
wallPostSchema.index({ status: 1, approvedAt: -1 });
wallPostSchema.index({ status: 1, likes: -1, approvedAt: -1 });
wallPostSchema.index({ status: 1, tags: 1, approvedAt: -1 });
wallPostSchema.index({ user: 1, createdAt: -1 });
wallPostSchema.index({ user: 1, source: 1 }); // one post per My designs design
wallPostSchema.index({ status: 1, createdAt: 1 }); // the admin's waiting list, oldest first

export default mongoose.model("WallPost", wallPostSchema);
