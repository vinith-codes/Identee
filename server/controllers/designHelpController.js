// controllers/designHelpController.js — "Ask the IDENTEE team to finish it" (Assistant round 6, 8 Nov 2026).
// POST /api/ai/help        (login)          the customer's request: their note, the tee, the chat, a mock-up picture
// GET  /api/ai/help        (admin / seller) the list, newest first
// PUT  /api/ai/help/:id    (admin / seller) { status: "done" | "new" }
import asyncHandler from "express-async-handler";
import DesignHelp from "../models/designHelpModel.js";
import User from "../models/userModel.js";
import { uploadFile } from "../utils/imageStorage.js";
import { createNotification } from "./notificationController.js";

const text = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// (14 Dec 2026) The customer's design, kept with the request when it is not too big. It used to be cut at 200,000
// characters of its JSON text and read back — cut in the middle, the text is no longer JSON, so a big design (many
// pictures, a team roster, long texts) made "Ask the IDENTEE team" fail with a 500 and the request was lost. Now: kept
// whole when it fits; else kept without its very long strings (pictures pasted in as data); else left out.
export const DESIGN_MAX = 200_000;
export function keptDesign(design) {
  if (!design || typeof design !== "object") return null;
  let json;
  try {
    json = JSON.stringify(design);
  } catch {
    return null; // (not plain data)
  }
  if (json.length <= DESIGN_MAX) return JSON.parse(json);
  const lighter = JSON.stringify(design, (k, v) => (typeof v === "string" && v.length > 2000 ? "" : v));
  return lighter.length <= DESIGN_MAX ? JSON.parse(lighter) : null;
}

export const requestHelp = asyncHandler(async (req, res) => {
  const note = text(req.body?.note, 1000);
  if (note.length < 3) {
    res.status(400);
    throw new Error("Tell us in a line what you'd like the tee to be.");
  }
  // one open request per customer at a time (a second one updates the first)
  const open = await DesignHelp.findOne({ user: req.user._id, status: "new" });
  const who = await User.findById(req.user._id).select("name phone contactPhone email").lean();
  const chat = (Array.isArray(req.body?.chat) ? req.body.chat : [])
    .slice(-30)
    .map((m) => ({ who: m?.who === "customer" ? "customer" : "assistant", text: text(m?.text, 1500) }))
    .filter((m) => m.text);
  // the front of the tee as the customer saw it (a data URL from the room), stored as a picture
  let mockupUrl = open?.mockupUrl || "";
  const m = String(req.body?.mockup || "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (m && m[2].length < 4_000_000) {
    try {
      mockupUrl = (await uploadFile(Buffer.from(m[2], "base64"), m[1], "design-help")).url;
    } catch (err) {
      console.error("[design-help] mock-up not stored:", err?.message || err);
    }
  }
  const fields = {
    user: req.user._id,
    name: who?.name || "",
    phone: who?.phone || who?.contactPhone || "",
    email: who?.email || "",
    garment: text(req.body?.garment, 60),
    colour: text(req.body?.colour, 60),
    size: text(req.body?.size, 10),
    note,
    chat,
    design: keptDesign(req.body?.design),
    mockupUrl,
    status: "new",
  };
  const doc = open ? await DesignHelp.findByIdAndUpdate(open._id, fields, { new: true }) : await DesignHelp.create(fields);
  await createNotification({ type: "NEW_ENQUIRY", title: "A customer asked the team to finish their tee", message: `${fields.name || "A customer"}: ${note.slice(0, 120)}`, link: "/admin/design-help" });
  res.status(201).json({ ok: true, id: doc._id, updated: Boolean(open) });
});

export const listHelp = asyncHandler(async (req, res) => {
  const rows = await DesignHelp.find().sort({ status: 1, createdAt: -1 }).limit(100).lean();
  res.json({ requests: rows, open: rows.filter((r) => r.status === "new").length });
});

export const setHelpStatus = asyncHandler(async (req, res) => {
  const status = req.body?.status === "done" ? "done" : "new";
  const doc = await DesignHelp.findByIdAndUpdate(req.params.id, { status, doneAt: status === "done" ? new Date() : null }, { new: true }).lean();
  if (!doc) {
    res.status(404);
    throw new Error("That request is gone.");
  }
  res.json({ ok: true, request: doc });
});
