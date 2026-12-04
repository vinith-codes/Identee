import mongoose from "mongoose";

// IDENTEE Wall (4 Dec 2026): one customer follows another (their new designs come first on the Following tab).
const wallFollowSchema = new mongoose.Schema(
  {
    follower: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    following: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);
wallFollowSchema.index({ follower: 1, following: 1 }, { unique: true });
wallFollowSchema.index({ following: 1 });

export default mongoose.model("WallFollow", wallFollowSchema);
