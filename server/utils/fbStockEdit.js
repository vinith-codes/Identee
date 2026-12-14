// (14 Dec 2026) Stock edits that don't wipe out sales made meanwhile.
//
// Restock and the product wizard used to send every size's stock as it was when the page was opened. A customer who
// bought 2 × M in between (checkout takes them off with $inc) was undone: M went back to 5 while 3 were left, and the
// shop oversold. Now the page also sends what it saw ("from"), and the server applies only the CHANGE the admin made
// (to − from) on top of today's stock. A size the admin didn't touch is left alone.

const MAX_STOCK = 100000;

// a whole stock count, or NaN
const count = (v) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : NaN;
};

// One Restock entry → { to, from }. A plain number (an older page) is { to, from: undefined } = set it as typed.
export const readStockEntry = (v) => {
  if (v && typeof v === "object") return { to: count(v.to), from: v.from === undefined || v.from === null ? undefined : count(v.from) };
  return { to: count(v), from: undefined };
};

// The new stock for one size: as typed when there is nothing to compare with (a new size, an older page), otherwise
// today's stock plus the admin's change, never below 0.
export const mergedStock = (live, to, from) => {
  if (!Number.isFinite(from) || !Number.isFinite(live)) return to;
  return Math.max(0, Math.min(MAX_STOCK, live + (to - from)));
};

// The wizard's save: wanted = [{ size, stock }] (as typed), before = { size: n } seen when the page was opened (null for
// a new colour or an older page), live = the colour's stockBySize in the database now.
export const mergeStockEdit = (live, wanted, before) =>
  wanted.map(({ size, stock }) => {
    const now = (Array.isArray(live) ? live : []).find((s) => s.size === size);
    const from = before && Object.prototype.hasOwnProperty.call(before, size) ? count(before[size]) : NaN;
    return { size, stock: now ? mergedStock(Number(now.stock) || 0, stock, from) : stock };
  });

// Restock of one colour as ONE atomic update: { inc, arrayFilters, set } for the sizes that changed.
// sizes = the colour's sizes; live = its stockBySize now; wanted = { size: number | { to, from } }.
// Sizes with a "from" become $inc of the change (atomic with checkout's own $inc); sizes without one are $set as typed.
// missing = sizes the colour has but its stock list lacks (an old product): the caller adds those the slow way.
// Throws (status 400) when a value is out of range.
export const restockUpdate = (sizes, live, wanted) => {
  const inc = {};
  const set = {};
  const arrayFilters = [];
  const missing = {};
  (sizes || []).forEach((size, i) => {
    if (!wanted || !Object.prototype.hasOwnProperty.call(wanted, size)) return;
    const { to, from } = readStockEntry(wanted[size]);
    if (!Number.isFinite(to) || to < 0 || to > MAX_STOCK) throw Object.assign(new Error(`Stock for ${size} must be 0 or more`), { status: 400 });
    if (!(Array.isArray(live) ? live : []).some((s) => s.size === size)) {
      missing[size] = to;
      return;
    }
    const path = `productdetails.stockBySize.$[s${i}].stock`;
    if (Number.isFinite(from)) {
      if (to === from) return; // not changed: leave what is there now
      inc[path] = to - from;
    } else set[path] = to;
    arrayFilters.push({ [`s${i}.size`]: size });
  });
  return { inc, set, arrayFilters, missing };
};
