// (14 Dec 2026) A team list: a one-letter size (S, M, L) counts only at the end of a line or right after the number;
// in the middle of a name it is an initial ("Karthik S 10" used to become size S and lose the S).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePlayers } from "../src/studio/teamOrder.js";

const sizes = ["S", "M", "L", "XL", "2XL", "3XL"];
const read = (text) => parsePlayers(text, sizes, "L").map((p) => [p.name, p.number, p.size]);

test("an initial in a name stays in the name", () => {
  assert.deepEqual(read("Karthik S 10"), [["Karthik S", "10", "L"]]);
  assert.deepEqual(read("S Karthik 10"), [["S Karthik", "10", "L"]]);
  assert.deepEqual(read("Vijay R 23 M"), [["Vijay R", "23", "M"]]);
});

test("the usual ways of writing a size still work", () => {
  assert.deepEqual(read("Arun 7 L"), [["Arun", "7", "L"]]);
  assert.deepEqual(read("Arun, 7, L"), [["Arun", "7", "L"]]);
  assert.deepEqual(read("Priya 5 M"), [["Priya", "5", "M"]]);
  assert.deepEqual(read("7 Arun Kumar XL"), [["Arun Kumar", "7", "XL"]]);
  assert.deepEqual(read("Arun - 10"), [["Arun", "10", "L"]]);
  assert.deepEqual(read("Karthik S"), [["Karthik", "", "S"]]); // a one-letter size at the very end is a size
  assert.deepEqual(read("Arun 7 L, Karthik 10 XL"), [["Arun", "7", "L"], ["Karthik", "10", "XL"]]);
  assert.deepEqual(read("Arun 7 small\nKavin 9 large"), [["Arun", "7", "S"], ["Kavin", "9", "L"]]);
});
