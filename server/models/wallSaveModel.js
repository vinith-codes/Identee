import mongoose from "mongoose";

// IDENTEE Wall (4 Dec 2026): a design saved to a board.
const wallSaveSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    board: { type: mongoose.Schema.Types.ObjectId, ref: "WallBoard", required: true },
    post: { type: mongoose.Schema.Types.ObjectId, ref: "WallPost", required: true },
  },
  { timestamps: true },
);
wallSaveSchema.index({ board: 1, post: 1 }, { unique: true });
wallSaveSchema.index({ user: 1, post: 1 });
wallSaveSchema.index({ board: 1, createdAt: -1 });
wallSaveSchema.index({ post: 1 });

export default mongoose.model("WallSave", wallSaveSchema);
