import mongoose from "mongoose";

// One Shop your IDENTEE collection's theme (1 Dec 2026): what the admin is working on (draft), what customers see
// (live), when it shows, and the earlier versions to go back to. The theme's shape: utils/shopTheme.js.
const shopThemeSchema = mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true }, // the collection ("ayyappa", "gta")
    draft: { type: mongoose.Schema.Types.Mixed, default: null },
    live: { type: mongoose.Schema.Types.Mixed, default: null }, // null = the plain look
    schedule: {
      mode: { type: String, enum: ["now", "dates"], default: "now" },
      from: { type: String, default: "" }, // "2026-11-16" (India's date)
      to: { type: String, default: "" },
    },
    // newest first, at most 20: { at, what, theme }
    versions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    previewToken: { type: String, default: "" }, // the private preview link (?themePreview=…) shows the draft
    // the tees the AI saw when it last made the theme: new tees since then → "refresh the theme?"
    madeFromTees: { type: [String], default: [] },
    madeAt: { type: Date },
    // the AI's own first theme (the "AI theme for this collection" look on the Start tab)
    aiLook: { type: mongoose.Schema.Types.Mixed, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

const ShopTheme = mongoose.model("ShopTheme", shopThemeSchema);
export default ShopTheme;
