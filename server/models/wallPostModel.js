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
    made: { type: Number, default: 0 }, // times "Put this on my tee" was pressed
  },
  { timestamps: true },
);
wallPostSchema.index({ status: 1, approvedAt: -1 });
wallPostSchema.index({ status: 1, likes: -1, approvedAt: -1 });
wallPostSchema.index({ status: 1, tags: 1, approvedAt: -1 });
wallPostSchema.index({ user: 1, createdAt: -1 });
wallPostSchema.index({ status: 1, createdAt: 1 }); // the admin's waiting list, oldest first

export default mongoose.model("WallPost", wallPostSchema);
