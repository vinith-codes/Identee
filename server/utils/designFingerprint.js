// utils/designFingerprint.js — (14 Dec 2026) a design must not change while the customer is paying for it.
// The price is worked out when the customer presses Pay, but a design is only locked once the order is placed (after
// the payment). In between, the design could be changed (Round Neck → Oversized, a photo added, 30 more team players)
// or deleted, and the changed design was what got ordered for the old price. Now each design's fingerprint is kept
// with the payment, and if it differs when the payment comes back, no order is placed and the payment is refunded.
import crypto from "crypto";
import Customization from "../models/customizationModel.js";

// what decides the price and the print: the garment, its colour, everything on it, the team list
const PRINTED = "garmentType color elements players";
const fingerprint = (d) => crypto.createHash("sha256").update(JSON.stringify([d.garmentType, d.color, d.elements, d.players])).digest("hex");

// { designId: fingerprint } for every design in the quote's lines ({} when there are none)
export async function designFingerprints(lines) {
  const ids = [...new Set((lines || []).map((l) => l?.customization).filter(Boolean).map(String))];
  if (!ids.length) return {};
  const docs = await Customization.find({ _id: { $in: ids } }).select(PRINTED).lean();
  return Object.fromEntries(docs.map((d) => [String(d._id), fingerprint(d)]));
}

// true when any design kept at Pay time has changed or is gone (a payment started before this check existed has none)
export async function designsChanged(kept, lines) {
  if (!kept || !Object.keys(kept).length) return false;
  const now = await designFingerprints(lines);
  return Object.entries(kept).some(([id, print]) => now[id] !== print);
}
