import mongoose from "mongoose";

// IDENTEE Wall (4 Dec 2026): one customer who put a Wall tee in their cart or ordered it. The maker is emailed once per
// customer when the tee goes into a cart ("Once per buyer", the owner's choice) and on every order; the emails never say
// who the customer is. This row is how "once" is kept.
const wallBuyerSchema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: "WallPost", required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    cartMailAt: { type: Date, default: null }, // when the maker was told it went into this customer's cart
    ordered: { type: Number, default: 0 }, // tees this customer ordered
  },
  { timestamps: true },
);
wallBuyerSchema.index({ post: 1, buyer: 1 }, { unique: true });

export default mongoose.model("WallBuyer", wallBuyerSchema);
