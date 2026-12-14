// The undo records of scripts/moveCloudinaryToServer.mjs (14 Dec 2026).
//
// What used to go wrong: the undo file was written with JSON.stringify, which turns a database id into a plain text
// before the script's own converter could see it, so undo.json held text ids. `undo` then looked for documents whose
// id was that text, found none, and still said "put the old links back". The file was also written only at the very
// end, and a second `swap --apply` replaced it (the first run's record was lost).
//
// Now each `swap --apply` writes its own file, undo-<time>.jsonl, one line per document BEFORE that document is
// changed; ids are written as { "$oid": "…" }. `undo` reads every undo file (newest first, the old undo.json last),
// turns ids back into database ids (also the plain-text ids of the old undo.json) and counts what it really found.
import mongoose from "mongoose";

const HEX_ID = /^[0-9a-f]{24}$/i;
const isObjectId = (v) => Boolean(v && typeof v === "object" && v._bsontype === "ObjectId");

// one line of an undo file
export const undoLine = (collection, id, fields) =>
  JSON.stringify({ collection, _id: isObjectId(id) ? { $oid: String(id) } : id, fields });

// the ids to try for an entry, best first: { $oid } -> a database id; a 24-hex text (old undo.json) -> a database id,
// then the text itself (a few collections may really use text ids); anything else as it is
export const undoIds = (id) => {
  if (id && typeof id === "object" && typeof id.$oid === "string" && HEX_ID.test(id.$oid)) return [new mongoose.Types.ObjectId(id.$oid)];
  if (typeof id === "string" && HEX_ID.test(id)) return [new mongoose.Types.ObjectId(id), id];
  return [id];
};

// the entries of one undo file: .jsonl (one entry per line) or the old undo.json (one list)
export const readUndoEntries = (text, name = "") => {
  if (name.endsWith(".jsonl")) {
    return String(text)
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));
  }
  const list = JSON.parse(String(text));
  return Array.isArray(list) ? list : [];
};

// the undo files in a folder, newest first: undo-<time>.jsonl (the time sorts as text), then the old undo.json —
// so a field changed in two runs ends with its very first (Cloudinary) value
export const undoFilesNewestFirst = (names) => {
  const runs = names.filter((n) => /^undo-.+\.jsonl$/.test(n)).sort().reverse();
  return names.includes("undo.json") ? [...runs, "undo.json"] : runs;
};

// a file name's time part, safe on Windows and Linux: 2026-12-14T10-30-05-123Z
export const undoStamp = (date = new Date()) => date.toISOString().replace(/[:.]/g, "-");
