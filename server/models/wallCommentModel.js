import mongoose from "mongoose";

// IDENTEE Wall (4 Dec 2026): a comment under a design — shown to others once the admin has approved it.
const wallCommentSchema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: "WallPost", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, maxlength: 300 },
    status: { type: String, enum: ["waiting", "approved", "rejected"], default: "waiting" },
  },
  { timestamps: true },
);
wallCommentSchema.index({ post: 1, status: 1, createdAt: 1 });
wallCommentSchema.index({ status: 1, createdAt: 1 });
wallCommentSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model("WallComment", wallCommentSchema);
