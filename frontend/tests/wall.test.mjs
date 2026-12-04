// IDENTEE Wall (4 Dec 2026) — the plain helpers of its pages (src/wall/wallHelpers.js): the columns, the card's shape,
// the tags, what the post form asks for, the feed's address and the picture handed to the Design Room.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIMITS, cardShape, columnsFor, fileProblem, postProblem, shortCount, sizeProblem, splitColumns, tagsFrom, timeAgo, wallAddress, wallPictureFrom, withPost } from "../src/wall/wallHelpers.js";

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

test("the post form asks for a picture, a title and the tick — in that order", () => {
  assert.equal(postProblem({ hasPicture: false, title: "", agree: false }), "Choose a picture.");
  assert.equal(postProblem({ hasPicture: true, title: " a ", agree: false }), "Give your design a title.");
  assert.match(postProblem({ hasPicture: true, title: "Tiger", agree: false }), /Tick the box/);
  assert.equal(postProblem({ hasPicture: true, title: "Tiger", agree: true }), "");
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
