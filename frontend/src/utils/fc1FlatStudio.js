// utils/fc1FlatStudio.js — small rules of the old flat studio (pages/CustomizePage.jsx), kept here so they can be tested.
// (14 Dec 2026)

// Unsaved designs are kept per garment + colour on this device; a design opened from My designs / the cart
// (?design=<id>) is kept under its own id, so it never mixes with the garment + colour draft.
export const draftKeyFor = (type, color, designId = null) =>
  designId ? `identee:design:${type}:design-${designId}` : `identee:design:${type}:${color}`;

// The kept copy of one draft: { elements, designAt } (designAt: the saved design's updatedAt it was made from).
export const readDraft = (key) => {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    return saved?.v === 2 && Array.isArray(saved.elements) ? { elements: saved.elements, designAt: saved.designAt || null } : { elements: [], designAt: null };
  } catch {
    return { elements: [], designAt: null };
  }
};

// (14 Dec 2026) A tee with an uploaded or AI-made picture costs a set amount more (once per tee); art library pictures
// and text only add nothing — the same rule as the server's checkout (server/utils/aiPricing.js hasPaidPicture) and the
// Design Room. The flat studio used to send Buy now the garment's price only, so the order page said ₹699 and the
// payment step then asked ₹799.
export const hasPaidPicture = (elements = []) =>
  elements.some((el) => el?.type === "image" && el.src && !el.artDesignId);

export const pictureAddOn = (elements, addOnInr) => {
  const n = Number(addOnInr);
  return hasPaidPicture(elements) ? (Number.isFinite(n) && n >= 0 ? n : 100) : 0;
};

// (14 Dec 2026) What the studio shows when the garment or colour changes (the Products panel, or Back/Forward):
// the new garment + colour's own kept draft when it has one; else, for the same garment, the design on screen moves
// to the new colour (as before); another garment starts empty (its print areas are different). A design opened by
// its id waits for the server (empty until it arrives). It used to keep the old design on screen and write it over
// the new colour's kept draft, which was lost.
export const designAfterSwitch = ({ fromType, toType, toDesignId, current, saved }) => {
  if (toDesignId) return { elements: [], carried: false };
  if (saved?.length) return { elements: saved, carried: false };
  if (fromType === toType && current?.length) return { elements: current, carried: true };
  return { elements: [], carried: false };
};

// (14 Dec 2026) Which saved elements to show when a design opens: this device's kept changes when they were made from
// this same saved version, else the saved design itself.
export const openedElements = (design, kept) => {
  const fromServer = (design?.elements || []).map((e, i) => ({ ...e, id: e.id || e._id || `el-${i}-${Date.now()}` }));
  if (kept?.elements?.length && kept.designAt && kept.designAt === (design?.updatedAt || null)) return kept.elements;
  return fromServer;
};
