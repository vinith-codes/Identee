// models/customizationModel.js

import mongoose from "mongoose";

// Layout v2 (current): every element belongs to a print position
// (data/printPositions.js) and x / y / width / height are % of THAT
// position's print box; fontSizePct is % of the box height. The design is
// therefore size-independent — the physical size comes from the position
// and the garment size chosen at order time.
// Layout v1 (older saves): % of the whole editor canvas, no position.
//
// A free place ("spot", 14 Nov 2026, data/panelModel.js): position "spot-1" and the spot's box in cm on the element
// itself, so every copy of a design keeps it. No defaults inside and `default: undefined`, so an element without a
// spot (every older design) is stored and read back exactly as before (a default would add it to every element).
const spotSchema = new mongoose.Schema(
  {
    key: { type: String },
    side: { type: String, enum: ["front", "back", "left", "right"] },
    label: { type: String },
    from: { type: String }, // the print area it started from, or null
    downCm: { type: Number }, // top edge below the collar seam (sleeves: below the sleeve's top seam)
    acrossCm: { type: Number }, // centre from the centre line, + = the wearer's left
    wCm: { type: Number },
    hCm: { type: Number },
    base: { type: String }, // the tee size it was measured on
    scale: { type: String, enum: ["G", "F"] }, // G grows with the tee size, F keeps the same cm
    free: { type: Boolean }, // (21 Nov 2026) placed by the Assistant as on its mockup: no print limits, only the tee itself
  },
  { _id: false },
);
const elementSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["image", "text"], required: true },
    position: { type: String }, // e.g. "centre-front" (v2)
    side: {
      type: String,
      enum: ["front", "back", "right", "left", "shorts"], // shorts = the co-ord set's shorts
      default: "front",
    },

    // image elements
    src: { type: String }, // Cloudinary URL (or legacy uploads/ path)
    // A large copy of the picture for printing (about 4,000 px), made by the admin from an order's
    // print-files window ("Enlarge for print"). The print files use it in place of src.
    printSrc: { type: String },
    // (16 Nov 2026) the admin dropped the AI's 4K copy: Prepare for print enlarges the original and won't copy it again
    aiCopyOff: { type: Boolean },
    // (7 Dec 2026) an IDENTEE Wall tee whose maker has not sent this picture's 4K print file yet (it is asked for when the
    // tee is ordered): "own" = the maker's own tee, no picture to print until the file comes (no src); "bigger" = a
    // My designs picture under 4K (src is that picture). Set only on Wall tees; cleared when the file arrives.
    waitFile: { type: String, enum: ["own", "bigger"] },
    // the picture made print-ready the approved way (6 Nov 2026: enlarged on Replicate, vector edge, 600 DPI), kept on
    // this server under print-work/<key>/; the print files draw it in place of src / printSrc
    printFile: {
      key: { type: String },
      width: { type: Number },
      height: { type: Number },
      keep: { type: Number }, // how many times bigger than the uploaded picture
      cm: { type: Number }, // the print width it was made for
      madeAt: { type: Date },
      // what the print team should know (8 Nov 2026): its real DPI at that width, dots under 0.1 mm² still in it
      // (and how many were taken out), how much of the ink is thinner than 0.3 mm, and whether the tee's own colour was left out
      realDpi: { type: Number },
      specks: { type: Number },
      specksDropped: { type: Number },
      thinPct: { type: Number },
      knockout: { type: Boolean },
      // which enlarger made it (15 Nov 2026): "topaz", "real-esrgan" (the admin chose it) or "real-esrgan-backup"
      // (Topaz failed, Real-ESRGAN stood in); not set when the picture was big enough and was not enlarged
      enlarger: { type: String, enum: ["topaz", "real-esrgan", "real-esrgan-backup"] },
      // (16 Nov 2026) made from the AI's 4K copy (printSrc), not from the uploaded picture
      aiCopy: { type: Boolean },
    },
    artDesignId: { type: mongoose.Schema.Types.ObjectId, ref: "ArtDesign" },
    // (21 Nov 2026) a part of the AI's laid-out side ("front" / "back"), cut out of one picture into a free place: making
    // that side again replaces every part marked so
    aiLayout: { type: String, enum: ["front", "back", "sleeve", "sleeve2"] }, // (sleeves: a sleeve print placed as on the mockup)

    // text elements
    text: { type: String, maxlength: 200 },
    fontFamily: { type: String, default: "Arial" },
    fontSizePct: { type: Number, default: 6 },
    color: { type: String, default: "#000000" },
    bold: { type: Boolean, default: false },
    italic: { type: Boolean, default: false },
    underline: { type: Boolean, default: false },
    align: {
      type: String,
      enum: ["left", "center", "right", "justify"],
      default: "left",
    },
    effect: {
      type: String,
      enum: ["straight", "arc-up", "arc-down"],
      default: "straight",
    },
    letterSpacingPct: { type: Number, default: 0 }, // % of the letter size
    lineHeight: { type: Number, default: 1.05 },
    strokeWidthPct: { type: Number, default: 0 }, // outline, % of the letter size (0 = none)
    strokeColor: { type: String },
    note: { type: String, maxlength: 300 },
    // Team orders: this text is replaced on each tee by that player's name / number
    role: { type: String, enum: ["name", "number"] },
    // Texts that always say the same thing (the team name on the chest and on the back):
    // changing one in the Design Room changes the others with the same link.
    link: { type: String, enum: ["team", "solo"] }, // solo = was linked, now changed on its own (can be switched back)

    // (23 Nov 2026, the owner: "the front side is fixed and the remaining all they can customize") a shop collection's
    // own logo (the GTA logo on the front of every GTA tee): the customer can't move, resize or remove it. No default,
    // so every other element is stored and read back exactly as before.
    fixed: { type: Boolean, default: undefined },

    // placement
    spot: { type: spotSchema, default: undefined }, // only on an element in a free place
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number },
    rotation: { type: Number, default: 0 },
    zIndex: { type: Number, default: 0 },
  },
  { _id: false },
);

const customizationSchema = new mongoose.Schema(
  {
    garmentType: { type: String, required: true }, // e.g. "round-neck-tshirt"
    color: { type: String, required: true }, // colour slug, e.g. "black"
    size: { type: String, default: null }, // garment size the customer designed for, e.g. "M"
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    layoutVersion: { type: Number, default: 1 },
    name: { type: String, default: "", trim: true }, // "Birthday squad tee" — shown in My designs
    // Pictures of the finished tee (Cloudinary identee/mockups), made in the 3D Design Room
    mockups: {
      front: { type: String, default: null },
      back: { type: String, default: null },
      left: { type: String, default: null },
      right: { type: String, default: null },
      // the IDENTEE neck label printed inside the back neck, close up (13 Nov 2026) — cart and order pages only
      label: { type: String, default: null },
    },
    // Team order: one tee per player, each with their own name and number (in place of
    // the texts marked role "name" / "number"). Empty = every tee is printed the same.
    // The cart and the order hold this design as sizes × quantities counted from this list.
    players: {
      type: [
        new mongoose.Schema(
          { name: { type: String, default: "" }, number: { type: String, default: "" }, size: { type: String, required: true } },
          { _id: false },
        ),
      ],
      default: [],
    },
    orderedAt: { type: Date, default: null }, // set when ordered → the design is locked
    hiddenAt: { type: Date, default: null }, // "deleted" by the customer but kept for an order
    // a copy of a Shop your IDENTEE design (ReadyDesign), made when the customer bought it (25 Oct 2026)
    fromReady: { type: mongoose.Schema.Types.ObjectId, ref: "ReadyDesign", default: null },
    // (4 Dec 2026) a tee from the IDENTEE Wall: the post's own locked copy (wallSource, owned by the maker, hidden) or a
    // buyer's copy of it. Either way it can't be changed — the buyer only picks sizes — and the buyer is never sent its
    // print files. No defaults, so every other design is stored and read back exactly as before.
    fromWall: { type: mongoose.Schema.Types.ObjectId, ref: "WallPost", default: undefined },
    wallSource: { type: Boolean, default: undefined },
    elements: {
      type: [elementSchema],
      validate: (v) => Array.isArray(v) && v.length > 0,
    },
  },
  { timestamps: true },
);

customizationSchema.index({ user: 1, hiddenAt: 1, updatedAt: -1 });

export default mongoose.model("Customization", customizationSchema);
