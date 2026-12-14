// (14 Dec 2026) Small pure helpers for the review's low fixes in the admin pages (group fb).

// Manage the shop → Collections: the list was loaded again (after a bulk action such as "Take out").
// The box used to start again from the saved data, wiping the admin's unsaved names, lines, home-page
// ticks and order. Now: no unsaved edits → the fresh rows; edits → the fresh counts/pictures with the
// admin's edits and order kept (collections that are gone drop out, new ones go at the end).
export function keepCollectionEdits(cur, oldStart, freshStart) {
  if (cur === oldStart) return freshStart;
  const fresh = new Map(freshStart.map((r) => [r.key, r]));
  const kept = cur
    .filter((r) => fresh.has(r.key))
    .map((r) => ({ ...fresh.get(r.key), name: r.name, text: r.text, home: r.home }));
  const have = new Set(kept.map((r) => r.key));
  return [...kept, ...freshStart.filter((r) => !have.has(r.key))];
}

// Money spent on AI, rounded to paise (adding 0.1 + 0.2 used to show "₹0.30000000000000004").
export const addRupees = (a, b) => Math.round(((Number(a) || 0) + (Number(b) || 0)) * 100) / 100;

// A request counter: only the newest request may show its answer (an older, slower one is ignored).
export function latestOnly() {
  let n = 0;
  return () => {
    const mine = ++n;
    return () => mine === n;
  };
}
