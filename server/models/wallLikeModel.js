import mongoose from "mongoose";

// IDENTEE Wall (4 Dec 2026): one customer's like of one design.
const wallLikeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    post: { type: mongoose.Schema.Types.ObjectId, ref: "WallPost", required: true },
  },
  { timestamps: true },
);
wallLikeSchema.index({ user: 1, post: 1 }, { unique: true });
wallLikeSchema.index({ post: 1 });

export default mongoose.model("WallLike", wallLikeSchema);
