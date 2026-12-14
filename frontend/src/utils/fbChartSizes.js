// (14 Dec 2026) Print sizes for the chart sizes the print team's sheet doesn't have (4XL, 5XL, kids' sizes), worked
// out exactly as the server does (server/data/printPositions.js withChartSizes): a size whose chest is as big as S or
// bigger takes the 3XL size; a smaller one (kids) takes the S size scaled by its chest against S. The admin's
// garment set-up drew 4XL / 5XL at the M–XL size, while they print at the 3XL size.

export const SHEET_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
const REGULAR_S_CHEST_IN = 38; // the server's value when the chart has no S row
const MIN_CM = 2;

export const onSheet = (size) => SHEET_SIZES.includes(size);

/** { big, ratio } for a chart size: big = takes the 3XL size; ratio = its chest against S (for a small one). */
export const chartBig = (size, chart) => {
  const list = Array.isArray(chart) ? chart : [];
  const chest = Number(list.find((r) => r.size === size)?.chest) || 0;
  const sChest = Number(list.find((r) => r.size === "S")?.chest) || REGULAR_S_CHEST_IN;
  return { big: !(chest > 0) || chest >= sChest, ratio: chest > 0 ? chest / sChest : 1 };
};

/** [w, h] cm for a size off the sheet, from the 3XL and S sizes ([w, h] or null). */
export const chartSizeCm = (size, chart, cm3xl, cmS) => {
  const { big, ratio } = chartBig(size, chart);
  if (big) return cm3xl || null;
  return cmS ? cmS.map((v) => Math.max(MIN_CM, Math.round(v * ratio))) : null;
};
