// The 8 "serious" findings of the 24 Dec 2026 usability walkthrough (reports/usability-24dec/findings.md).
// Rules are tested as rules; where the mistake was in a page itself (nothing to call without a browser), the page's
// own line is checked, so the old line coming back fails here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { firstRow, isSampleRow, isSampleText, rowsBeforePaste, sampleList, sampleWordsLeft } from "../src/studio/sampleWords.js";
import { TEMPLATES } from "../src/studio/designTemplates.js";
import { filled, parsePlayers, sizeCounts } from "../src/studio/teamOrder.js";
import { ARRIVES, READY_SEND_DAYS, RULES, arrivesIn, designKind, itemKind } from "../src/utils/policyRules.js";
import { moreForFree } from "../src/utils/fc2Shop.js";
import { loginWhy } from "../src/utils/loginWhy.js";

const SIZES = ["XS", "S", "M", "L", "XL", "2XL"];
const page = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const tee = (key) => TEMPLATES.find((t) => t.key === key).items.map((i, n) => ({ id: `e${n}`, type: "text", text: i.text, role: i.role }));
const texts = (left) => left.map((s) => s.text);

/* ---------- 1. Review: the tee shows its print and turns ---------- */
test("1: behind Review the tee is never held still by an Assistant left big", () => {
  const room = page("studio/DesignRoomPage.jsx");
  const still = room.match(/still=\{([^}]+)\}/)[1];
  const held = (step, o) => Function("active", "narrow", "assist", "assistSmall", "step", `return ${still}`)(o.active ?? null, o.narrow, o.assist, o.small, step);
  assert.equal(held("review", { narrow: true, assist: true, small: false }), false);
  assert.equal(held("design", { narrow: true, assist: true, small: false }), true); // still saves the phone's battery there
  assert.equal(held("design", { narrow: true, assist: true, small: true }), false);
});

/* ---------- 2. sample words ---------- */
test("2: untouched sample words are found, each once; the customer's own words are not", () => {
  assert.deepEqual(texts(sampleWordsLeft(tee("team"))), ["TEAM NAME", "PLAYER", "07"]);
  assert.deepEqual(texts(sampleWordsLeft(tee("team-office"))), ["COMPANY", "YOUR NAME"]);
  assert.deepEqual(texts(sampleWordsLeft(tee("team-event"))), ["EVENT NAME", "YOUR NAME"]);
  assert.deepEqual(texts(sampleWordsLeft([{ id: 1, type: "text", text: "YOUR TEXT" }, { id: 2, type: "text", text: " your  text\nhere " }])), ["YOUR TEXT", "your text here"]);
  const own = tee("team").map((e) => ({ ...e, text: { "TEAM NAME": "CHENNAI KINGS", PLAYER: "ARUN", "07": "18" }[e.text] }));
  assert.deepEqual(sampleWordsLeft(own), []);
  assert.deepEqual(sampleWordsLeft([{ id: 1, type: "image", src: "x" }]), []);
});
test("2: a finished line of a layout, and a number typed as ordinary words, are not questioned", () => {
  assert.deepEqual(sampleWordsLeft(tee("birthday")), []);
  assert.deepEqual(sampleWordsLeft(tee("class")), []);
  assert.deepEqual(sampleWordsLeft(tee("couple")), []);
  assert.equal(isSampleText({ type: "text", text: "10" }), false);
  assert.equal(isSampleText({ type: "text", text: "10", role: "number" }), true);
});
test("2: the name and number each player replaces are not asked about, the team name and a left-over example row are", () => {
  const players = [{ id: "a", name: "Arun", number: "07", size: "L" }];
  assert.deepEqual(texts(sampleWordsLeft(tee("team"), { teamMode: true, players })), ["TEAM NAME"]);
  assert.deepEqual(sampleWordsLeft(tee("team-back"), { teamMode: true, players }), []);
  const old = [...players, { id: "b", name: "PLAYER", number: "07", size: "M" }];
  assert.deepEqual(sampleWordsLeft(tee("team-back"), { teamMode: true, players: old }), [{ text: "07 PLAYER", playerId: "b" }]);
});
test("2: the question reads as a sentence", () => {
  assert.equal(sampleList([{ text: "YOUR TEXT" }]), "“YOUR TEXT”");
  assert.equal(sampleList([{ text: "TEAM NAME" }, { text: "PLAYER" }, { text: "07" }]), "“TEAM NAME”, “PLAYER” and “07”");
});
test("2: Add to cart and Buy now both ask before saving", () => {
  const room = page("studio/DesignRoomPage.jsx");
  for (const fn of ["order", "addToCart"]) {
    const body = room.slice(room.indexOf(`const ${fn} = async () => {`)).slice(0, 700);
    assert.ok(body.indexOf("samplesFine()") > 0 && body.indexOf("samplesFine()") < body.indexOf("saveDesign("), fn);
  }
});

/* ---------- 3. pasting a list ---------- */
test("3: three pasted players are three tees; the example row and an empty row make way", () => {
  const pasted = parsePlayers("Arun 7 L\nDivya 23 M\nKarthik 10 XL", SIZES, "M");
  const example = { id: 1, name: "PLAYER", number: "07", size: "M" };
  assert.equal([...[example].filter(filled), ...pasted].length, 4); // what the page did before
  const after = [...rowsBeforePaste([example, { id: 2, name: "", number: "", size: "M" }]), ...pasted];
  assert.equal(after.length, 3);
  assert.deepEqual(sizeCounts(after), [{ size: "L", qty: 1 }, { size: "M", qty: 1 }, { size: "XL", qty: 1 }]);
});
test("3: a row the customer typed or changed is never dropped", () => {
  const rows = [
    { name: "Meena", number: "", size: "S" },
    { name: "", number: "07", size: "M" },
    { name: "PLAYER", number: "99", size: "M" },
    { name: "PLAYER ONE", number: "07", size: "M" },
  ];
  assert.deepEqual(rowsBeforePaste(rows), rows);
  assert.equal(isSampleRow({ name: "YOUR NAME", number: "" }), true);
});
test("3: a new list starts with the customer's own words from the tee, never the example ones", () => {
  assert.deepEqual(firstRow(tee("team"), "M"), { name: "", number: "", size: "M" });
  const typed = tee("team").map((e) => (e.role === "name" ? { ...e, text: "ARUN" } : e));
  assert.deepEqual(firstRow(typed, "L"), { name: "ARUN", number: "", size: "L" });
});

/* ---------- 4. the ready-made tee page ---------- */
test("4: no size is chosen for the customer, and the button says how many are added", () => {
  const ready = page("pages/ReadyDesignPage.jsx");
  const sets = [...ready.matchAll(/setQtys\(([^\n]*)/g)].map((m) => m[1]);
  // (30 Dec 2026) only the sizes the customer picked themselves before the login come back; else it starts empty
  assert.ok(sets.some((s) => s.startsWith("Object.fromEntries(sold.map((x) => [x.size, x.qty])));")), "starts with nothing of ours");
  assert.match(ready, /const sold = asked\?\.items\.filter\([^\n]*\) \|\| \[\];/);
  assert.ok(!sets.some((s) => /\]: 1 \}/.test(s)), "no size preselected");
  assert.match(ready, /Add \$\{pieces\} to cart/);
});

/* ---------- 5. delivery in the total ---------- */
test("5: the Order Summary and the cart show the server's delivery and total, not one of their own", () => {
  const summary = page("components/checkout/OrderSummaryStep.jsx");
  assert.match(summary, /label="Total Amount" value=\{price \? price\.total/);
  assert.match(summary, /label="Delivery" value=\{price \? price\.shippingAmount/);
  assert.doesNotMatch(summary, /estimatedTotal/);
  assert.match(page("pages/CartPage.jsx"), /price \? price\.total : total/);
});
test("5: how many more for free delivery", () => {
  const rule = { rate: 100, freeFrom: 3 };
  assert.equal(moreForFree(rule, 1), "Add 2 more pieces for free delivery");
  assert.equal(moreForFree(rule, 2), "Add 1 more piece for free delivery");
  assert.equal(moreForFree(rule, 3), "");
  assert.equal(moreForFree(null, 1), "");
});

/* ---------- 6. when it arrives ---------- */
test("6: the days are the Shipping & Delivery page's own, making + delivery", () => {
  assert.deepEqual(ARRIVES, { ready: [4, 9], custom: [5, 11], team: [8, 14] });
  const policy = page("pages/PolicyPage.jsx");
  assert.match(policy, /import \{ READY_SEND_DAYS, RULES \} from "\.\.\/utils\/policyRules"/);
  assert.doesNotMatch(policy, /\d–\d working days/, "no number typed into the page again");
  assert.deepEqual([RULES.makeDays, RULES.teamMakeDays, RULES.deliveryDays, READY_SEND_DAYS], ["2–4 working days", "5–7 working days", "3–7 working days", "1–2 working days"]);
});
test("6: the slowest tee of the order decides, and it is always “about”", () => {
  assert.equal(arrivesIn(["custom"]), "about 5–11 working days");
  assert.equal(arrivesIn(["ready", "ready"]), "about 4–9 working days");
  assert.equal(arrivesIn(["ready", "custom", "team"]), "about 8–14 working days");
  assert.equal(arrivesIn([]), "");
});
test("6: what each line of a cart or a Buy now is", () => {
  assert.equal(itemKind({ _id: "1", customization: { players: [{ name: "A" }], fromReady: "x" } }), "team");
  assert.equal(itemKind({ _id: "1", customization: { players: [], fromReady: "x" } }), "custom", "a Shop tee is printed after the order");
  assert.equal(itemKind({ _id: "1", customization: { players: [] } }), "custom");
  assert.equal(itemKind({ _id: "1", product: { _id: "p" } }), "ready");
  assert.equal(itemKind({ _id: "buynow-1-M", product: { _id: "d" } }), "custom");
  assert.equal(itemKind({ _id: "buynow-1-M", product: { _id: "d", shopTee: true } }), "custom");
  assert.equal(itemKind({ _id: "1", product: { _id: "p", readyDesignSlug: "goa" } }), "custom");
  assert.equal(itemKind({ _id: "buynow-1-M", product: { _id: "p", productdetails: {} } }), "ready", "a product kept in stock");
  assert.equal(designKind({ players: [], fromReady: "x" }), "custom");
  assert.equal(itemKind({ _id: "buynow-1-M", product: { _id: "d", team: true } }), "team");
  assert.equal(designKind({ fromWall: "w" }), "custom");
});

/* ---------- 7. the login says why ---------- */
test("7: the reason, the way back, and “safe” only when the page checked it", () => {
  const w = loginWhy({ from: "/customize/oversized-tee", why: "cart", of: "design", safe: true });
  assert.equal(w.reason, "Log in to add your tee to the cart.");
  assert.match(w.then, /Your design is safe/);
  assert.deepEqual(w.back, { to: "/customize/oversized-tee", label: "Back to my design" });
  assert.doesNotMatch(loginWhy({ from: "/customize/x", why: "cart", of: "design", safe: false }).then, /safe/);
  assert.equal(loginWhy({ from: "/ready-made/design/a?colour=white", why: "cart", of: "tee" }).back.label, "Back to the tee");
});
test("7: opened from the menu nothing is claimed, and the way back stays on this site", () => {
  for (const state of [null, undefined, {}, { from: "/cart" }, { why: "toString", from: "/cart" }]) {
    assert.deepEqual(loginWhy(state), { reason: "", then: "", back: { to: "/", label: "Back to the shop" } });
  }
  for (const from of ["//evil.example", "/\\evil.example", "https://evil.example", "/login?next=/x", { to: "/x" }]) {
    assert.equal(loginWhy({ from, why: "cart", of: "design" }).back.to, "/");
  }
});
test("7: the new-customer line is at least 4.5 : 1 on the black page", () => {
  const login = page("pages/LoginPage.jsx");
  const at = login.indexOf("New to IDENTEE?");
  const colour = login.slice(at - 700, at).match(/color: "(#[0-9A-F]{6})"/i)[1];
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (hex) => (lum(hex) + 0.05) / (lum("#0B0B0C") + 0.05);
  assert.ok(ratio(colour) >= 4.5, `${colour}: ${ratio(colour).toFixed(1)}`);
  assert.ok(ratio("#5A5852") < 4.5); // the old colour
});

/* ---------- 8. team orders ---------- */
test("8: a team layout starts as each person's own, and the players come before the print check in Review", () => {
  const room = page("studio/DesignRoomPage.jsx");
  assert.match(room, /if \(tpl\.team\) setTeam\(true\)/);
  const review = room.indexOf('<section className="dr-review"');
  const list = room.indexOf("<TeamList players", review);
  assert.ok(review > 0 && list > review && list < room.indexOf('className="dr-printcheck"', review));
  assert.match(room, /Add players →/);
});
