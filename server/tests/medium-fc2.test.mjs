// (14 Dec 2026) Review fix H8: a ready-made tee's "Add to cart" / "Buy now" used to reuse the customer's earlier copy
// even after they changed it in "Customize this tee", so a different tee was ordered. Now only a copy still exactly as
// the tee shown is reused for ordering; changing it goes back to the copy they were changing.
import { test } from "node:test";
import assert from "node:assert/strict";
import Customization from "../models/customizationModel.js";
import { pickReadyCopy, sameAsShopTee } from "../controllers/readyDesignController.js";

const design = {
  garmentType: "oversized-tshirt",
  // a shop design's elements are loose objects (extra keys like `slot`, no defaults)
  elements: [
    { type: "text", position: "centre-front", side: "front", text: "HELLO", x: 10, y: 20, width: 50, slot: "title" },
    { type: "image", position: "centre-back", side: "back", src: "/uploads/art/lion.png", x: 0, y: 0, width: 100, height: 80 },
  ],
};
const copyOf = (elements, extra = {}) => new Customization({ garmentType: design.garmentType, color: "black", elements, ...extra });

test("a copy made from the shop tee and never changed counts as the tee shown", () => {
  const fresh = copyOf(design.elements);
  assert.equal(sameAsShopTee(fresh, design), true);
});

test("a copy with changed words or an added photo is not the tee shown", () => {
  const words = copyOf([{ ...design.elements[0], text: "MY NAME" }, design.elements[1]]);
  const photo = copyOf([...design.elements, { type: "image", position: "centre-front", side: "front", src: "/uploads/designs/me.jpg", x: 5, y: 5, width: 40 }]);
  assert.equal(sameAsShopTee(words, design), false);
  assert.equal(sameAsShopTee(photo, design), false);
});

test("ordering reuses only an unchanged copy; changing goes back to the changed one", () => {
  const changed = copyOf([{ ...design.elements[0], text: "MY NAME" }, design.elements[1]]);
  const asShown = copyOf(design.elements);
  // newest first: the changed copy was edited last
  assert.equal(pickReadyCopy([changed], design, false), null); // → a new copy is made for the cart
  assert.equal(pickReadyCopy([changed, asShown], design, false), asShown);
  assert.equal(pickReadyCopy([asShown, changed], design, true), changed);
  assert.equal(pickReadyCopy([asShown], design, true), asShown);
  assert.equal(pickReadyCopy([], design, true), null);
});
