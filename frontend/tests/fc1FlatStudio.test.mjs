// The old flat studio's rules (utils/fc1FlatStudio.js, 14 Dec 2026): the picture price on Buy now, which design shows
// after another garment or colour is picked, and which elements show when a saved design is opened.
import { test } from "node:test";
import assert from "node:assert/strict";

const box = new Map();
globalThis.localStorage = {
  getItem: (k) => (box.has(k) ? box.get(k) : null),
  setItem: (k, v) => box.set(k, String(v)),
  removeItem: (k) => box.delete(k),
};

const { draftKeyFor, readDraft, hasPaidPicture, pictureAddOn, designAfterSwitch, openedElements } = await import("../src/utils/fc1FlatStudio.js");

const text = { id: "t", type: "text", text: "HI", position: "center-front" };
const upload = { id: "u", type: "image", src: "/uploads/designs/a.png", position: "center-front" };
const art = { id: "a", type: "image", src: "/uploads/art/b.png", artDesignId: "art1", artPrice: 0, position: "center-front" };

test("H3: an uploaded picture adds the picture price once per tee; text and art library pictures add nothing", () => {
  assert.equal(hasPaidPicture([text, art]), false);
  assert.equal(pictureAddOn([text, art], 100), 0);
  assert.equal(pictureAddOn([text, upload], 100), 100);
  assert.equal(pictureAddOn([upload, { ...upload, id: "u2" }], 100), 100, "once per tee, however many pictures");
  assert.equal(pictureAddOn([upload], 150), 150, "the admin's amount");
  assert.equal(pictureAddOn([upload], 0), 0, "the admin can set it to nothing");
  assert.equal(pictureAddOn([upload], undefined), 100, "₹100 until the amount arrives");
});

test("H4: a design opened by its id is kept under its own key, apart from the garment + colour draft", () => {
  assert.equal(draftKeyFor("polo", "black"), "identee:design:polo:black");
  assert.equal(draftKeyFor("polo", "black", "d1"), "identee:design:polo:design-d1");
});

test("H4: opening a design shows the saved one, or this device's changes made from that same saved version", () => {
  const design = { _id: "d1", updatedAt: "2026-12-14T10:00:00Z", elements: [{ _id: "s1", type: "text", text: "SAVED" }] };
  const fresh = openedElements(design, { elements: [], designAt: null });
  assert.equal(fresh[0].text, "SAVED");
  assert.equal(fresh[0].id, "s1", "the saved element's id is used as its id");
  const kept = { elements: [{ id: "k", type: "text", text: "CHANGED HERE" }], designAt: "2026-12-14T10:00:00Z" };
  assert.equal(openedElements(design, kept)[0].text, "CHANGED HERE");
  const stale = { ...kept, designAt: "2026-12-01T10:00:00Z" };
  assert.equal(openedElements(design, stale)[0].text, "SAVED", "changes made from an older saved version are not shown");
});

test("H7: another colour opens its own kept draft — the design on screen is not written over it", () => {
  const blackDraft = [{ ...text, text: "BLACK" }];
  const next = designAfterSwitch({ fromType: "polo", toType: "polo", current: [{ ...text, text: "WHITE" }], saved: blackDraft });
  assert.deepEqual(next, { elements: blackDraft, carried: false });
});

test("H7: another colour with no draft of its own takes the design along; another garment starts empty", () => {
  const current = [text];
  assert.deepEqual(designAfterSwitch({ fromType: "polo", toType: "polo", current, saved: [] }), { elements: current, carried: true });
  assert.deepEqual(designAfterSwitch({ fromType: "polo", toType: "hoodie", current, saved: [] }), { elements: [], carried: false });
  assert.deepEqual(designAfterSwitch({ fromType: "polo", toType: "polo", toDesignId: "d1", current, saved: [] }), { elements: [], carried: false }, "an opened design waits for the server");
});

test("readDraft: a kept draft and its saved version; junk reads as empty", () => {
  localStorage.setItem("k1", JSON.stringify({ v: 2, elements: [text], designAt: "x" }));
  assert.deepEqual(readDraft("k1"), { elements: [text], designAt: "x" });
  localStorage.setItem("k2", "{not json");
  assert.deepEqual(readDraft("k2"), { elements: [], designAt: null });
  assert.deepEqual(readDraft("missing"), { elements: [], designAt: null });
});
