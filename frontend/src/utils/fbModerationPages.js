// (14 Dec 2026) "Show more" on Admin → IDENTEE Wall asked for page 2, 3 … by number. Designs approved (or comments
// handled) on page 1 leave the server's list, so page 2 of the NEW list started further on and the ones that moved up
// were never shown until a reload. Now the next request starts where the shown list ends: the page holding the first
// item not shown yet (the items before it are all on screen), and whatever is already shown is left out.

/** The page to ask for when `shown` items of this state are still on screen (pages of `perPage`, counted from 1). */
export const nextPageFor = (shown, perPage) => Math.floor(Math.max(0, shown) / Math.max(1, perPage)) + 1;

/** The list with the new items added once (by id), in the server's order. */
export const addNew = (cur, incoming) => {
  const have = new Set((cur || []).map((x) => x.id));
  return [...(cur || []), ...(incoming || []).filter((x) => !have.has(x.id))];
};
