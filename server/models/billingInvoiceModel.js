import mongoose from "mongoose";
import Counter from "./counterModel.js";

const billingInvoiceSchema = mongoose.Schema(
  {
    logo: { type: String },

    from: {
      name: String,
      businessName: String,
      email: String,
      address: String,
      phone: String,
      businessNumber: String,
    },

    to: {
      name: String,
      email: String,
      address: String,
      phone: String,
      mobile: String,
      fax: String,
    },

    invoiceNumber: { type: String, unique: true },
    date: { type: Date, required: true },

    items: [
      {
        description: { type: String, required: true },
        hsnCode: { type: String, default: "6109" },
        rate: { type: Number, required: true },
        qty: { type: Number, required: true },
        cgst: { type: Number, default: 0 },
        sgst: { type: Number, default: 0 },
        amount: { type: Number, required: true },
      },
    ],

    subtotal: { type: Number, default: 0 },
    cgstTotal: { type: Number, default: 0 },
    sgstTotal: { type: Number, default: 0 },

    // ✅ Coupon / discount support
    coupon: {
      code: { type: String },
      percentage: { type: Number },
      discountAmount: { type: Number, default: 0 },
    },

    shippingPrice: { type: Number, default: 0 },
    total: { type: Number, default: 0 },

    notes: { type: String },
    signature: { type: String },
  },
  { timestamps: true }
);

// ── Auto-generate invoice number before saving ─────────────────────────────
// (14 Dec 2026) Two fixes:
// - no `next`: this Mongoose version passes the save options, not a callback, so `next()` threw "next is not a
//   function" and a billing invoice could never be saved (the same bug settingModel.js describes);
// - its own counter and prefix: it used the `invoice-<year>` counter of the formal IDT-YYYY-NNNNNN order invoices
//   (orderControler.js), so every billing invoice would have used up an IDT number — a gap in the GST invoice series
//   — and its VF-YYYY-NNNN looked like an order number.
billingInvoiceSchema.pre("save", async function () {
  if (this.isNew && !this.invoiceNumber) {
    const year = new Date().getFullYear();
    const counter = await Counter.findByIdAndUpdate(
      `billing-invoice-${year}`,
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    // Format: BILL-2026-0001
    this.invoiceNumber = `BILL-${year}-${String(counter.seq).padStart(4, "0")}`;
  }
});

const BillingInvoice = mongoose.model("BillingInvoice", billingInvoiceSchema);
export default BillingInvoice;