// IDENTEE Wall (4 Dec 2026) — the plain helpers of its pages (src/wall/wallHelpers.js): the columns, the card's shape,
// the tags, what the post form asks for, the feed's address and the picture handed to the Design Room.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOUR_K, LIMITS, cardShape, columnsFor, fileProblem, fourKProblem, pickedSizes, sameShape, shortCount, sizeProblem, splitColumns, tagsFrom, timeAgo, wallAddress, wallPictureFrom, wallFileProblem, teePostProblem, withPost, ownSidesUsed, filesNote } from "../src/wall/wallHelpers.js";

test("two columns on a phone, up to five on a wide screen", () => {
  assert.equal(columnsFor(360), 2);
  assert.equal(columnsFor(375), 2);
  assert.equal(columnsFor(699), 2);
  assert.equal(columnsFor(768), 3);
  assert.equal(columnsFor(1100), 4);
  assert.equal(columnsFor(1440), 5);
});

test("designs are dealt to the shortest column, newest first across the top, and none is lost", () => {
  const items = [
    { id: "a", width: 100, height: 200 }, // tall
    { id: "b", width: 100, height: 100 },
    { id: "c", width: 100, height: 100 },
    { id: "d", width: 100, height: 100 },
    { id: "e", width: 200, height: 100 }, // wide
  ];
  const cols = splitColumns(items, 2);
  assert.deepEqual(cols.map((c) => c.map((i) => i.id)), [["a", "d"], ["b", "c", "e"]]);
  // the first row is the first designs, left to right
  const three = splitColumns(items, 3);
  assert.deepEqual(three.map((c) => c[0].id), ["a", "b", "c"]);
  assert.equal(three.flat().length, items.length);
  // a broken count still gives one column; nothing in gives empty columns
  assert.deepEqual(splitColumns(items, 0).length, 1);
  assert.deepEqual(splitColumns(null, 3), [[], [], []]);
});

test("a card keeps the picture's own shape, between a wide strip and a tall poster", () => {
  assert.equal(cardShape({ width: 1000, height: 1500 }), "1 / 1.500");
  assert.equal(cardShape({ width: 1000, height: 9000 }), "1 / 2.400");
  assert.equal(cardShape({ width: 9000, height: 1000 }), "1 / 0.500");
  assert.equal(cardShape({}), "1 / 1.000"); // (size unknown: a square)
});

test("tags are kept the way the server keeps them: lower case, no doubles, five at most, other scripts whole", () => {
  assert.deepEqual(tagsFrom("Christmas, team tees #Red, christmas"), ["christmas", "team-tees", "red"]);
  assert.deepEqual(tagsFrom("a,b,c,d,e,f,g"), ["a", "b", "c", "d", "e"]);
  assert.equal(tagsFrom("a,b,c,d,e,f,g").length, LIMITS.tags);
  assert.deepEqual(tagsFrom("  ,, ## "), []);
  assert.deepEqual(tagsFrom("தமிழ், हिंदी"), ["தமிழ்", "हिंदी"]); // (vowel signs stay)
  assert.ok(tagsFrom("x".repeat(60))[0].length <= 24);
});

test("a picked file is checked before it is sent", () => {
  assert.equal(fileProblem(null), "Choose a picture.");
  assert.match(fileProblem({ type: "application/pdf", name: "a.pdf", size: 10 }), /not a picture/);
  assert.match(fileProblem({ type: "image/png", name: "a.png", size: (LIMITS.fileMb + 1) * 1024 * 1024 }), /too large/);
  assert.equal(fileProblem({ type: "image/jpeg", name: "a.jpg", size: 2000 }), "");
  assert.equal(fileProblem({ type: "", name: "PHOTO.JPG", size: 2000 }), ""); // (a phone that gives no type)
  assert.match(sizeProblem(500, 400), /small \(500 px\)/);
  assert.equal(sizeProblem(600, 300), "");
  assert.equal(sizeProblem(300, 2000), "");
});

// (4 Dec 2026) the Wall shows tees: posted from My designs, or the maker's own tee pictures, with 4K print files
test("a print file is 4K, and a 4K file sent for a smaller picture is the same shape", () => {
  assert.equal(FOUR_K, 3840);
  assert.equal(fourKProblem(3840, 1000), "");
  assert.equal(fourKProblem(2000, 4096), "");
  assert.match(fourKProblem(2048, 2048), /2048 × 2048 px.*4K/);
  assert.equal(sameShape(4096, 4096, 1024, 1024), true);
  assert.equal(sameShape(4096, 2048, 1024, 1024), false);
  assert.equal(wallFileProblem(null), "Choose a file.");
  assert.match(wallFileProblem({ type: "image/png", name: "a.png", size: (LIMITS.printMb + 1) * 1024 * 1024 }), /too large/);
  assert.equal(wallFileProblem({ type: "image/png", name: "big.png", size: 40 * 1024 * 1024 }), "", "a 40 MB 4K PNG is fine");
  assert.match(wallFileProblem({ type: "application/pdf", name: "a.pdf", size: 10 }), /not a picture/);
});

test("the tee post form asks for each thing in turn — pictures and places only, no print files", () => {
  const design = { id: "d1", pictures: [{ index: 0, fourK: false }, { index: 2, fourK: true }] };
  const base = { title: "Tiger tee", agree: true };
  assert.equal(teePostProblem({ ...base, from: "design" }), "Choose one of your designs.");
  // (7 Dec 2026) a picture under 4K needs nothing now: its 4K file is asked for when the tee is ordered
  assert.equal(teePostProblem({ ...base, from: "design", design }), "");
  assert.equal(teePostProblem({ ...base, from: "own" }), "Choose the tee style.");
  assert.equal(teePostProblem({ ...base, from: "own", garment: "oversized-tee" }), "Choose the tee colour.");
  const own = { ...base, from: "own", garment: "oversized-tee", colour: "black" };
  assert.match(teePostProblem({ ...own, sides: {} }), /at least one side/);
  assert.match(teePostProblem({ ...own, sides: { front: { position: "centre-front" } } }), /picture of the tee's front/);
  assert.match(teePostProblem({ ...own, sides: { front: { mockup: "/m.png" } } }), /where the front print goes/);
  assert.match(teePostProblem({ ...own, sides: { front: { mockup: "/m.png", position: "centre-front" }, back: { mockup: "/b.png" } } }), /where the back print goes/);
  assert.equal(teePostProblem({ ...own, sides: { front: { mockup: "/m.png", position: "centre-front" } } }), "");
  assert.equal(teePostProblem({ ...own, title: "ab", sides: { front: { mockup: "/m.png", position: "centre-front" } } }), "Give your tee a title.");
  assert.match(teePostProblem({ ...own, agree: false, sides: { front: { mockup: "/m.png", position: "centre-front" } } }), /Tick the box/);
  // (5 Dec 2026) sleeves: ticked, a picture of the sleeve optional — but something shows the tee
  const front = { mockup: "/m.png", position: "centre-front" };
  assert.equal(teePostProblem({ ...own, sides: { front, left: { on: true, position: "left-sleeve" } } }), "", "no sleeve picture needed");
  assert.equal(teePostProblem({ ...own, sides: { front, right: { on: false, mockup: "/r.png" } } }), "", "an unticked sleeve is left out");
  assert.match(teePostProblem({ ...own, sides: { front, left: { on: true } } }), /where the left sleeve print goes/);
  assert.match(teePostProblem({ ...own, sides: { left: { on: true, position: "left-sleeve" } } }), /front or back/);
  assert.equal(teePostProblem({ ...own, sides: { right: { on: true, mockup: "/r.png", position: "right-sleeve" } } }), "", "a sleeve with its picture can stand alone");
  assert.deepEqual(ownSidesUsed({ front, back: {}, left: { on: false, position: "left-sleeve" }, right: { on: true, position: "right-sleeve" } }).map(([s]) => s), ["front", "right"]);
});

test("the maker is told about the 4K print files their tee still needs", () => {
  assert.equal(filesNote(null), "");
  assert.equal(filesNote({ asked: true, waiting: [] }), "");
  assert.match(filesNote({ asked: false, waiting: [{ index: 0 }] }), /When someone orders it, we'll ask you for its 4K print file\./);
  assert.match(filesNote({ asked: true, waiting: [{ index: 0 }, { index: 1 }] }), /Ordered! Please send its 2 print files \(4K\)/);
  // the team asked before anyone ordered it
  const early = filesNote({ asked: true, ordered: false, waiting: [{ index: 0 }] });
  assert.equal(/Ordered/.test(early), false);
  assert.match(early, /Please send its 4K print file, so we can print it as soon as someone orders it/);
});

test("the sizes a buyer picked, as the cart wants them", () => {
  assert.deepEqual(pickedSizes({ L: 2, S: 1, M: 0, XL: 140 }, ["S", "M", "L", "XL"]), [{ size: "S", qty: 1 }, { size: "L", qty: 2 }, { size: "XL", qty: 99 }]);
  assert.deepEqual(pickedSizes({}, ["S"]), []);
  assert.deepEqual(pickedSizes({ XXL: 3 }, ["S"]), [], "only the tee's own sizes");
});

test("the feed's address holds the tab, the search and the tag", () => {
  assert.equal(wallAddress(), "/wall");
  assert.equal(wallAddress({ tab: "new", q: "  ", tag: "" }), "/wall");
  assert.equal(wallAddress({ tab: "liked" }), "/wall?tab=liked");
  assert.equal(wallAddress({ q: " red tiger ", tag: "team-tees" }), "/wall?q=red+tiger&tag=team-tees");
});

test("a like or a save changes only that design in the list", () => {
  const list = [{ id: "a", likes: 1 }, { id: "b", likes: 5 }];
  const next = withPost(list, "b", { liked: true, likes: 6 });
  assert.deepEqual(next, [{ id: "a", likes: 1 }, { id: "b", likes: 6, liked: true }]);
  assert.equal(next[0], list[0]); // (the others are the same objects: their cards don't redraw)
  assert.deepEqual(withPost(list, "a", (p) => ({ likes: p.likes + 1 }))[0], { id: "a", likes: 2 });
  assert.deepEqual(withPost(null, "a", {}), []);
});

test("times and counts read plainly", () => {
  const now = new Date("2026-12-04T12:00:00Z").getTime();
  assert.equal(timeAgo("2026-12-04T11:59:40Z", now), "just now");
  assert.equal(timeAgo("2026-12-04T11:55:00Z", now), "5 min ago");
  assert.equal(timeAgo("2026-12-04T09:00:00Z", now), "3 h ago");
  assert.equal(timeAgo("2026-12-03T11:00:00Z", now), "1 day ago");
  assert.equal(timeAgo("2026-12-01T11:00:00Z", now), "3 days ago");
  assert.equal(timeAgo("not a date", now), "");
  assert.equal(shortCount(0), "0");
  assert.equal(shortCount(999), "999");
  assert.equal(shortCount(1200), "1.2k");
  assert.equal(shortCount(2000), "2k");
  assert.equal(shortCount(15400), "15k");
});

test("“Put this on my tee” hands the Design Room a checked picture — or nothing", () => {
  const picture = { url: " /uploads/wall/a.png ", width: 1200.4, height: "1600", about: "Roaring tiger", wall: "656565656565656565656565", by: "Asha" };
  assert.deepEqual(wallPictureFrom({ picture }), { url: "/uploads/wall/a.png", width: 1200, height: 1600, about: "Roaring tiger", wall: "656565656565656565656565", by: "Asha", kind: "wall" });
  // the size not known: the room measures the picture itself
  assert.deepEqual(wallPictureFrom({ picture: { url: "/uploads/wall/a.png", wall: "abc" } }), { url: "/uploads/wall/a.png", width: 0, height: 0, about: "", wall: "abc", by: "", kind: "wall" });
  // anything else in the state is not a Wall picture
  assert.equal(wallPictureFrom(null), null);
  assert.equal(wallPictureFrom({ idea: "a tiger" }), null);
  assert.equal(wallPictureFrom({ picture: { url: "/uploads/x.png" } }), null); // (no Wall design behind it)
  assert.equal(wallPictureFrom({ picture: { url: 12, wall: "abc" } }), null);
  assert.equal(wallPictureFrom({ picture: { url: "x".repeat(700), wall: "abc" } }), null);
});
