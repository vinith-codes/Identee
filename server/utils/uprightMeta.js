// utils/uprightMeta.js — a picture's size the way it is shown (14 Dec 2026).
// sharp's metadata() gives the size as the picture is stored, before a phone photo's turn is applied (EXIF
// orientation 5–8: taken with the phone sideways) — even when .rotate() was called first. Code that then reads the
// turned pixels (.rotate().raw()) needs the turned size: with the stored one, a portrait phone photo's rows were read
// at the wrong width, so "Prepare for print" scrambled it, and the AI's 4K copy was asked for in the wrong shape.
import sharp from "sharp";

export async function uprightMeta(input, options = {}) {
  const meta = await sharp(input, options).metadata();
  return (meta.orientation || 1) >= 5 ? { ...meta, width: meta.height, height: meta.width } : meta;
}
