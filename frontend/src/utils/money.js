// "₹1,299" — Indian digit grouping
// (29 Dec 2026) one formatter for all prices: toLocaleString makes a new one for every price it writes, and the home page
// writes its prices again with every letter it types on the tee
const inIndia = new Intl.NumberFormat("en-IN");
export const money = (n) => `₹${inIndia.format(Number(n || 0))}`;
