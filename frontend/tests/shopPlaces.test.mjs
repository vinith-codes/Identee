// Add a tee → "AI: suggest where it prints" (4 Dec 2026): the free check of which places a picture fits, before the AI
// is asked (src/studio/shopPlaces.js), and a chosen layout turned into the tee (buildShopTee).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRINT_AREA_CATALOG, positionsForGarment } from "../../server/data/printPositions.js";
import { buildShopTee } from "../src/studio/shopTeeBuilder.js";
import { MIN_DPI, layoutName, layoutShort, layoutTee, layoutWords, placesFor, placesRequest } from "../src/studio/shopPlaces.js";

// the live Oversized Tee: every front, back and sleeve area
const printAreas = PRINT_AREA_CATALOG.filter((a) => ["front", "back", "left", "right"].includes(a.side)).map((a) => ({ key: a.key, offered: true, width: (a.cm || [10, 30])[0], height: (a.cm || [10, 30])[1] }));
const all = positionsForGarment({ key: "oversized-tee", printAreas }).positions;
const oversized = { key: "oversized-tee", label: "Oversized", sizes: ["S", "M", "L"], positions: all, shop: { style: "Oversized", wearer: "Unisex", colours: ["black"] } };
const keys = (list) => list.map((x) => x.key);

test("a big square design fits the chest, the back and the small places — not the thin strips", () => {
  const { fits, left } = placesFor({ w: 4000, h: 4000 }, all, "M");
  for (const k of ["centre-front", "full-front", "full-back", "left-chest", "centre-back"]) assert.ok(keys(fits).includes(k), k);
  for (const k of ["chest-line", "vertical-front", "front-left-vertical", "vertical-back"]) {
    assert.ok(!keys(fits).includes(k), k);
    assert.equal(left.find((l) => l.key === k)?.why, "wrong shape", k);
  }
  // every place fits sharp, and says how big it prints
  for (const f of fits) {
    assert.ok(f.dpi >= MIN_DPI, f.key);
    assert.ok(f.printCm[0] > 0 && f.printCm[0] <= f.areaCm[0] + 0.1 && f.printCm[1] <= f.areaCm[1] + 0.1, f.key);
    assert.ok(["front", "back", "sleeve"].includes(f.side));
  }
});

test("a word (wide) fits a line across the chest; a tall design fits down the side", () => {
  const word = keys(placesFor({ w: 5000, h: 900 }, all, "M").fits);
  assert.ok(word.includes("chest-line"));
  assert.ok(!word.includes("vertical-front") && !word.includes("front-left-vertical"));
  const tall = keys(placesFor({ w: 900, h: 4500 }, all, "M").fits);
  assert.ok(tall.includes("vertical-front") && tall.includes("front-left-vertical"));
  assert.ok(!tall.includes("chest-line"));
});

test("a small picture is kept off the big places: it would print soft", () => {
  const { fits, left } = placesFor({ w: 700, h: 700 }, all, "M");
  for (const k of ["lower-left", "left-sleeve", "nape"]) assert.ok(keys(fits).includes(k), k);
  for (const k of ["full-back", "full-front", "centre-front"]) assert.equal(left.find((l) => l.key === k)?.why, "would print soft", k);
  // nothing known: nothing fits
  assert.deepEqual(placesFor(null, all), { fits: [], left: [] });
  assert.deepEqual(placesFor({ w: 4000, h: 4000 }, []).fits, []); // (a style without print areas)
});

test("a style without an area never offers it", () => {
  const fewer = all.filter((p) => !["full-front", "vertical-back"].includes(p.key));
  const got = keys(placesFor({ w: 4000, h: 4000 }, fewer, "M").fits);
  assert.ok(!got.includes("full-front") && !got.includes("vertical-back"));
});

test("only the added pictures are sent, each with the places it fits", () => {
  const body = placesRequest({ front: { url: "/uploads/designs/a.png", w: 4000, h: 4000 }, back: null, sleeve: { url: "/uploads/designs/s.png", w: 120, h: 120 } }, all, "M");
  assert.deepEqual(body.pictures, [{ box: "front", url: "/uploads/designs/a.png" }, { box: "sleeve", url: "/uploads/designs/s.png" }]);
  assert.ok(body.choices.front.length > 5);
  assert.equal(body.choices.sleeve, undefined); // (120 px fits nowhere sharp: the AI isn't offered it)
  assert.deepEqual(Object.keys(body.choices.front[0]).sort(), ["areaCm", "dpi", "key", "printCm"]);
});

test("a layout becomes the tee: one picture on the chest AND big on the back", () => {
  const front = { url: "/uploads/designs/tiger.png", w: 4000, h: 4000 };
  const layout = { title: "Chest logo + big back", short: "Chest + Back", places: [{ picture: "front", spot: "left-chest" }, { picture: "front", spot: "full-back" }] };
  const t = layoutTee(layout, { front, back: null, sleeve: null });
  assert.deepEqual([t.frontSpot, t.backSpot, t.sleeveSpot], ["left-chest", "full-back", "none"]);
  assert.equal(t.front, front);
  assert.equal(t.back, front);
  const tee = buildShopTee({ garment: oversized, catalog: all, ...t });
  assert.equal(tee.elements.length, 2);
  assert.deepEqual(tee.elements.map((e) => e.side).sort(), ["back", "front"]);
  assert.ok(tee.elements.every((e) => e.src === front.url));
  assert.equal(layoutWords(layout), "Front: small logo on the chest · Back: big on the back");
  // a second place on one side, or a picture that isn't there, is left out
  const odd = layoutTee({ places: [{ picture: "front", spot: "centre-front" }, { picture: "front", spot: "left-chest" }, { picture: "back", spot: "nape" }] }, { front, back: null, sleeve: null });
  assert.deepEqual([odd.frontSpot, odd.backSpot], ["centre-front", "none"]);
  // both sleeves
  const sl = layoutTee({ places: [{ picture: "sleeve", spot: "both-sleeves" }] }, { front: null, back: null, sleeve: front });
  assert.equal(buildShopTee({ garment: oversized, catalog: all, ...sl }).elements.length, 2);
});

test("each ticked layout gets its own name when more than one is made", () => {
  const l = { short: "Big Back" };
  assert.equal(layoutName("Tiger Saranam", l, 1), "Tiger Saranam");
  assert.equal(layoutName("Tiger  Saranam ", l, 3), "Tiger Saranam – Big Back");
  assert.equal(layoutName("Tiger", {}, 3), "Tiger");
});

test("a layout changed by hand is named from its places, front first", () => {
  assert.equal(layoutShort([{ picture: "front", spot: "nape" }, { picture: "front", spot: "left-chest" }]), "Chest Logo + Neck");
  assert.equal(layoutShort([{ picture: "sleeve", spot: "both-sleeves" }, { picture: "front", spot: "full-back" }]), "Big Back + Sleeves");
  assert.equal(layoutShort([]), "");
});
