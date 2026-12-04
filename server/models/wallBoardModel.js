import mongoose from "mongoose";

// IDENTEE Wall (4 Dec 2026): a customer's own named board ("Christmas ideas") that designs are saved to.
const wallBoardSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, maxlength: 40 },
    key: { type: String, required: true }, // the name in lower case: one board per name
    isPublic: { type: Boolean, default: true }, // off: only its owner sees it
    count: { type: Number, default: 0 },
    cover: { type: String, default: "" }, // the picture of the design saved last
  },
  { timestamps: true },
);
wallBoardSchema.index({ user: 1, key: 1 }, { unique: true });
wallBoardSchema.index({ user: 1, updatedAt: -1 });

export default mongoose.model("WallBoard", wallBoardSchema);
