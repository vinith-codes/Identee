// Add a tee → "AI: suggest where it prints" (4 Dec 2026): what the AI is asked, how its answer is checked, the laptop's
// stand-in, and the request's refusals (services/shopPlaces.js, controllers/shopPlacesController.js). No AI is called.
import test from "node:test";
import assert from "node:assert/strict";
import { MAX_LAYOUTS, SPOTS, cleanChoices, cleanLayouts, mockLayouts, placesPrompt } from "../services/shopPlaces.js";
import { suggestPlaces } from "../controllers/shopPlacesController.js";

const place = (key, dpi = 250) => ({ key, areaCm: [30, 40], printCm: [28, 28], dpi });
const choices = cleanChoices({ front: ["left-chest", "centre-front", "full-back", "nape", "left-sleeve"].map((k) => place(k)), back: [place("full-back")] });

test("only known places and picture boxes are kept, with numbers kept sane", () => {
  const c = cleanChoices({ front: [place("left-chest"), place("left-chest"), place("not-a-place"), { key: "nape", areaCm: [-3, "x"], printCm: [9e9, 2], dpi: "abc" }], hat: [place("nape")], back: "nope" });
  assert.deepEqual(Object.keys(c), ["front"]);
  assert.deepEqual(c.front.map((x) => x.key), ["left-chest", "nape"]);
  assert.deepEqual(c.front[1], { key: "nape", areaCm: [0, 0], printCm: [120, 2], dpi: 0 });
  assert.deepEqual(cleanChoices(null), {});
});

test("the AI is told each picture's places, in plain words, with their sizes", () => {
  const p = placesPrompt({ name: "Tiger Saranam", pictures: [{ box: "front" }, { box: "back" }], choices });
  assert.match(p, /Tiger Saranam/);
  assert.match(p, /Picture 1 — id "front"/);
  assert.match(p, /Picture 2 — id "back"/);
  assert.match(p, /"left-chest": Small logo on the chest/);
  assert.match(p, /prints there at about 28×28 cm \(sharp\)/);
  assert.match(p, /at most ONE place on the front, ONE on the back and ONE on the sleeves/);
  assert.ok(!/"vertical-front"/.test(p)); // (a place this picture doesn't fit is not offered)
});

test("the AI's answer is checked: listed places only, one per side, no repeats, six at most", () => {
  const answer = {
    layouts: [
      { title: "Chest logo + big back", short: "Chest + Back", reason: "Classic streetwear.", places: [{ picture: "front", spot: "left-chest" }, { picture: "front", spot: "full-back" }] },
      { title: "Same again", places: [{ picture: "front", spot: "full-back" }, { picture: "front", spot: "left-chest" }] }, // (a repeat)
      { title: "Two fronts", places: [{ picture: "front", spot: "centre-front" }, { picture: "front", spot: "left-chest" }] }, // (second front dropped)
      { title: "Not listed", places: [{ picture: "front", spot: "vertical-front" }] }, // (no place left: dropped)
      { title: "Unknown picture", places: [{ picture: "sleeve", spot: "left-sleeve" }] },
      { title: "<b>Back</b> picture", short: "Back · Big", places: [{ picture: "back", spot: "full-back" }] },
      ...["nape", "left-sleeve", "centre-front"].map((k) => ({ title: k, places: [{ picture: "front", spot: k }] })),
      { title: "Too many", places: [{ picture: "front", spot: "nape" }, { picture: "front", spot: "centre-front" }] },
    ],
  };
  const got = cleanLayouts(answer, choices);
  assert.equal(got.length, MAX_LAYOUTS);
  assert.deepEqual(got[0], { title: "Chest logo + big back", short: "Chest + Back", reason: "Classic streetwear.", places: [{ picture: "front", spot: "left-chest" }, { picture: "front", spot: "full-back" }] });
  assert.deepEqual(got[1].places, [{ picture: "front", spot: "centre-front" }]);
  assert.deepEqual([got[2].title, got[2].short], ["b Back /b picture", "Back Big"]); // (no tags or dots kept in the words)
  assert.deepEqual(got[2].places, [{ picture: "back", spot: "full-back" }]);
  assert.ok(got.every((l) => l.places.every((p) => SPOTS[p.spot])));
  assert.ok(!got.some((l) => l.title === "Not listed" || l.title === "Unknown picture"));
  assert.deepEqual(cleanLayouts({ layouts: "x" }, choices), []);
  assert.deepEqual(cleanLayouts(null, choices), []);
});

test("the laptop's stand-in answers with real layouts from the picture's places", () => {
  const got = mockLayouts(choices);
  assert.ok(got.length >= 4);
  assert.ok(got.every((l) => l.title.startsWith("MOCK") && l.places.length));
  assert.deepEqual(got[0].places, [{ picture: "front", spot: "full-back" }]);
  assert.deepEqual(mockLayouts({}), []);
});

// the request, with the stand-in answering
const call = async (body) => {
  const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  let error = null;
  await suggestPlaces({ body, user: { _id: "6566000000000000000000aa" } }, res, (err) => (error = err));
  return { status: error ? res.statusCode : 200, message: error?.message, body: res.body };
};

test("the request: refused without pictures or places, answered by the stand-in on the laptop", async () => {
  const was = process.env.AI_CHAT_PROVIDER;
  process.env.AI_CHAT_PROVIDER = "mock";
  try {
    assert.deepEqual(await call({}).then((r) => [r.status, r.message]), [400, "Add a picture first."]);
    const small = await call({ pictures: [{ box: "front", url: "/uploads/designs/a.png" }], choices: {} });
    assert.equal(small.status, 400);
    assert.match(small.message, /too small to print sharp/);
    const ok = await call({ name: "Tiger", pictures: [{ box: "front", url: "/uploads/designs/a.png" }, { box: "hat", url: "/x" }], choices });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.layouts.length >= 4);
    assert.equal(ok.body.cost, 0);
  } finally {
    if (was === undefined) delete process.env.AI_CHAT_PROVIDER;
    else process.env.AI_CHAT_PROVIDER = was;
  }
});
