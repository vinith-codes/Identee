// utils/fc2Shop.js — small helpers for the 14 Dec 2026 review fixes (product page cart add, checkout coupon and saved
// address, Wall sleeve places). Pure functions, so they can be tested without a browser.

// The cart line for one ready-made product in one size (the server keeps one line per product + size). The product
// may be the populated product or just its id.
export function cartLineFor(items, productId, size) {
  if (!Array.isArray(items) || !productId) return null;
  const want = String(productId);
  return (
    items.find((it) => {
      if (!it || it.customization || it.size !== size) return false;
      const p = it.product;
      const pid = p && typeof p === "object" ? p._id : p;
      return pid != null && String(pid) === want;
    }) || null
  );
}

// The coupon's money off, worked out from today's subtotal (not frozen when it was applied).
export function couponOff(subtotal, coupon) {
  const pct = Number(coupon?.percentage) || 0;
  const sub = Number(subtotal) || 0;
  if (pct <= 0 || sub <= 0) return 0;
  return Math.round((sub * pct) / 100);
}

// (24 Dec 2026) "Add 2 more pieces for free delivery", under a delivery charge ("" when there is nothing to add)
export const moreForFree = (rule, pieces) => {
  const more = rule && pieces ? rule.freeFrom - pieces : 0;
  return more > 0 ? `Add ${more} more piece${more === 1 ? "" : "s"} for free delivery` : "";
};

// Checkout's remembered address + coupon belong to one login: someone else (or nobody) gets nothing back.
export function checkoutSavedFor(saved, userId) {
  if (!saved || typeof saved !== "object") return {};
  if (!userId || !saved.owner || String(saved.owner) !== String(userId)) return {};
  return saved;
}

// Wall "My own tee pictures": once the new tee style's print places are here, a ticked sleeve gets the style's only
// sleeve place (there is nothing to choose then), keeps a place still on this style, and is unticked when this style
// has no print place on that sleeve (it isn't shown, so it couldn't be changed). Unchanged → the same object back.
export function fitSleevesToStyle(sides, positions) {
  let changed = false;
  const next = { ...(sides || {}) };
  for (const side of ["left", "right"]) {
    const s = next[side];
    if (!s?.on) continue;
    const places = (positions || []).filter((p) => p?.side === side);
    let fixed = s;
    if (!places.length) fixed = { ...s, on: false, position: "", mockup: "", mockupFile: null };
    else if (!places.some((p) => p.key === s.position)) fixed = { ...s, position: places.length === 1 ? places[0].key : "" };
    if (fixed !== s && (fixed.on !== s.on || fixed.position !== s.position)) {
      next[side] = fixed;
      changed = true;
    }
  }
  return changed ? next : sides;
}
