import mongoose from "mongoose";

// IDENTEE Wall (4 Dec 2026): a customer told us something on the Wall is not right (a design or a comment).
const wallReportSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    post: { type: mongoose.Schema.Types.ObjectId, ref: "WallPost", required: true },
    comment: { type: mongoose.Schema.Types.ObjectId, ref: "WallComment", default: null }, // set: the report is about this comment
    reason: { type: String, default: "", maxlength: 200 },
    status: { type: String, enum: ["new", "done"], default: "new" },
  },
  { timestamps: true },
);
wallReportSchema.index({ status: 1, createdAt: 1 });
wallReportSchema.index({ user: 1, post: 1, comment: 1 }, { unique: true });

export default mongoose.model("WallReport", wallReportSchema);
