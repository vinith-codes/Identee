// controllers/shopPlacesController.js — Admin → Shop your IDENTEE → Add a tee: "AI: suggest where it prints" (4 Dec 2026)
// services/shopPlaces.js has the prompt and the checks.
import asyncHandler from "express-async-handler";
import fs from "fs/promises";
import AiUsage from "../models/aiUsageModel.js";
import { readSettings } from "./aiController.js";
import { aiTextConfigured, askJsonWithImage } from "../services/aiTextService.js";
import { localFilePath } from "../utils/imageStorage.js";
import { BOXES, cleanChoices, cleanLayouts, lookPicture, mockLayouts, placesPrompt } from "../services/shopPlaces.js";

const refuse = (res, status, message) => {
  res.status(status);
  throw new Error(message);
};
const mock = () => process.env.AI_CHAT_PROVIDER?.trim() === "mock";

/**
 * POST /api/studio/shop/places (admin)
 * body: { name, pictures: [{ box: "front" | "back" | "sleeve", url: "/uploads/…" }], choices: { front: [{ key, areaCm, printCm, dpi }], … } }
 * -> { layouts: [{ title, short, reason, places: [{ picture, spot }] }], seen, cost }
 */
export const suggestPlaces = asyncHandler(async (req, res) => {
  const name = String(req.body?.name || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const choices = cleanChoices(req.body?.choices);
  const seenBox = new Set();
  const pictures = (Array.isArray(req.body?.pictures) ? req.body.pictures : [])
    .map((p) => ({ box: String(p?.box || ""), url: String(p?.url || "") }))
    .filter((p) => BOXES.includes(p.box) && p.url && !seenBox.has(p.box) && seenBox.add(p.box))
    .filter((p) => choices[p.box]);
  if (!(Array.isArray(req.body?.pictures) && req.body.pictures.length)) refuse(res, 400, "Add a picture first.");
  if (!pictures.length) refuse(res, 400, "These pictures are too small to print sharp on any place — use bigger ones.");

  if (mock()) return res.json({ layouts: mockLayouts(choices), seen: "MOCK: the stand-in answered (no AI on this laptop run).", cost: 0 });
  if (!aiTextConfigured()) refuse(res, 503, "The AI is not set up on this server.");

  const images = [];
  for (const p of pictures) {
    const file = localFilePath(p.url);
    const buffer = file ? await fs.readFile(file).catch(() => null) : null;
    if (!buffer) refuse(res, 400, "A picture couldn't be found on the server — add it again.");
    try {
      images.push(await lookPicture(buffer));
    } catch {
      refuse(res, 400, "A picture couldn't be opened — it may be damaged.");
    }
  }

  const prompt = placesPrompt({ name, pictures, choices });
  let layouts = [];
  let seen = "";
  let calls = 0;
  // one more try when the answer doesn't fit (rare): each look costs about one chat message
  for (let i = 0; i < 2 && !layouts.length; i++) {
    calls += 1;
    try {
      const answer = await askJsonWithImage(prompt, images, 0.5, undefined, { timeoutMs: 60_000 });
      layouts = cleanLayouts(answer, choices);
      seen = String(answer?.seen || "").replace(/\s+/g, " ").trim().slice(0, 160);
    } catch (err) {
      console.error("[shop places] AI failed:", err.message);
      if (err.status === 503) break;
    }
  }
  const settings = await readSettings();
  const cost = Math.round(calls * (Number(settings.chatPricePerMessageInr) || 0) * 100) / 100;
  await AiUsage.create({ user: req.user._id, kind: "placement", prompt: `Shop tee places — ${name || "a new tee"} (${pictures.length} picture${pictures.length === 1 ? "" : "s"})`, images: 0, costInr: cost, model: "placement" }).catch((err) =>
    console.error("[shop places] usage not recorded:", err.message),
  );
  if (!layouts.length) refuse(res, 502, "The AI couldn't suggest places just now. Please try again in a minute.");
  res.json({ layouts, seen, cost });
});
