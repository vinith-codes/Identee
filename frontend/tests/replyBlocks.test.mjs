// The Assistant's longer answers laid out (studio/replyBlocks.js, 8 Dec 2026 — free chat like ChatGPT).
import { test } from "node:test";
import assert from "node:assert/strict";
import { inlineParts, isRich, textBlocks } from "../src/studio/replyBlocks.js";
import { garmentFacts } from "../src/studio/assistantExtras.js";

test("the garment's fit, fabric and description go to the Assistant — only what is filled in", () => {
  assert.deepEqual(garmentFacts({ fit: "oversized", fabrics: [{ key: "c240", name: "240 GSM Cotton" }, { key: "x", name: " " }], description: "  Heavy   cotton, drop shoulder " }), { fit: "oversized", fabric: "240 GSM Cotton", about: "Heavy cotton, drop shoulder" });
  assert.deepEqual(garmentFacts({ fit: "weird", fabrics: [], description: "" }), {});
  assert.deepEqual(garmentFacts(null), {});
});

test("a one-line answer stays plain text, exactly as before", () => {
  assert.equal(isRich("Done — your name is on the back."), false);
  assert.equal(isRich(""), false);
  assert.equal(isRich(null), false);
});

test("paragraphs, bullet lists and numbered lists", () => {
  const b = textBlocks("DTF means **Direct to Film**.\n\nWhy it is good:\n- bright colours\n* soft feel\n• lasts long\n\n1. print\n2. press");
  assert.deepEqual(b.map((x) => x.kind), ["p", "p", "ul", "ol"]);
  assert.deepEqual(b[0].lines[0], [{ text: "DTF means " }, { text: "Direct to Film", bold: true }, { text: "." }]);
  assert.equal(b[2].items.length, 3);
  assert.deepEqual(b[3].items.map((i) => i[0].text), ["print", "press"]);
  assert.equal(b[3].start, 1);
  assert.equal(isRich("a\n\nb"), true);
});

test("a list right under a line, lines kept inside a paragraph, a numbered list starting at 3", () => {
  const b = textBlocks("Try these:\n- black\n- maroon\nThat's all.\nBye");
  assert.deepEqual(b.map((x) => x.kind), ["p", "ul", "p"]);
  assert.equal(b[2].lines.length, 2);
  assert.equal(textBlocks("3. third\n4. fourth")[0].start, 3);
});

test("an indented line continues its list item", () => {
  const b = textBlocks("- first point\n  still the first\n- second");
  assert.equal(b[0].items.length, 2);
  assert.equal(b[0].items[0].map((p) => p.text).join(""), "first point still the first");
});

test("a star inside bold words (a not-out cricket score) stays inside the bold", () => {
  assert.deepEqual(inlineParts("Dhoni made **91* off 79 balls** in the final."), [{ text: "Dhoni made " }, { text: "91* off 79 balls", bold: true }, { text: " in the final." }]);
  assert.deepEqual(inlineParts("**a** and **b**"), [{ text: "a", bold: true }, { text: " and " }, { text: "b", bold: true }]);
});

test("nothing is ever HTML: tags stay as text, a lone ** stays as it is", () => {
  assert.deepEqual(inlineParts("<b>hi</b> **x"), [{ text: "<b>hi</b> **x" }]);
  const b = textBlocks("<script>alert(1)</script>");
  assert.equal(b[0].lines[0][0].text, "<script>alert(1)</script>");
});

test("a Tamil answer with a list", () => {
  const b = textBlocks("உங்கள் டீக்கு:\n- **கருப்பு** நிறம்\n- தங்க எழுத்து");
  assert.deepEqual(b.map((x) => x.kind), ["p", "ul"]);
  assert.deepEqual(b[1].items[0][0], { text: "கருப்பு", bold: true });
});
