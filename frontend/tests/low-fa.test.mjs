// Review fixes, low findings of group fa (14 Dec 2026): a typed two-line request on a names-only team tee
// (assistantScript), a message of several photos still sending when the page closed (chatStore.keptChat), and the
// "Add tees from a list" counts (shopTeeMaker.teesToMake).
import { test } from "node:test";
import assert from "node:assert/strict";
import { replyTo, firstState, looksLikeNames } from "../src/studio/assistantScript.js";
import { keptChat } from "../src/studio/chatStore.js";
import { readTeeList, teesToMake } from "../src/studio/shopTeeMaker.js";
import { makeCtx, actOf } from "./helpers.mjs";

/* ---------- E4: names-only team tee ---------- */
const namesTee = makeCtx({ hasRoles: true, roles: { name: true, number: false } });
const say = (text, ctx = namesTee) => replyTo(text, ctx, firstState());

test("names-only tee: a typed two-line request is not taken as two players", () => {
  const a = actOf(say("make the name gold\nmove it up").out);
  assert.notEqual(a?.type, "players");
  assert.equal(looksLikeNames("make the name gold\nmove it up"), false);
});

test("names-only tee: a real list of names still becomes one tee each", () => {
  const a = actOf(say("Arun Kumar L\nKarthik XL\nPriya S").out);
  assert.equal(a?.type, "players");
  assert.deepEqual(a.players.map((p) => p.name), ["Arun Kumar", "Karthik", "Priya"]);
});

test("a list with a number on every line works on any team tee, as before", () => {
  const ctx = makeCtx({ hasRoles: true, roles: { name: true, number: true } });
  assert.equal(actOf(say("Arun 7 L\nKarthik 10 XL", ctx).out)?.type, "players");
});

/* ---------- E3: several photos still sending ---------- */
test("a message of several photos still on this device becomes a 'not sent' line", () => {
  const chat = [
    { from: "me", text: "use these", photos: [{ url: "blob:http://x/1" }, { url: "blob:http://x/2" }], sending: "p1" },
    { from: "me", photos: [{ url: "/uploads/a.jpg" }, { url: "/uploads/b.jpg" }] },
    { from: "me", photo: { url: "blob:http://x/3" }, sending: "p2" },
  ];
  const out = keptChat(chat);
  assert.deepEqual(out[0], { from: "me", text: "use these (2 photos not sent)" });
  assert.equal(out[1].photos.length, 2); // sent ones stay as they are
  assert.deepEqual(out[2], { from: "me", text: "(photo not sent)" });
});

/* ---------- G1: Add tees from a list ---------- */
const LIST = JSON.stringify({ collection: "ayyappa", garments: ["oversized-tee"], tees: [{ name: "Sun Rider", front: "f.png", colours: ["Black"] }, { name: "Moon", front: "f.png", colours: ["Black"] }] });
const garments = [{ key: "oversized-tee", label: "Oversized Tee", colours: [{ name: "Black", slug: "black", hex: "#000" }] }];

test("a tee saved but never put in the shop is offered for publishing, not counted as made", () => {
  const list = readTeeList(LIST, ["f.png"]);
  assert.deepEqual(list.problems, []);
  const [sun, moon] = list.tees;
  const designs = [{ _id: "d1", garmentType: "oversized-tee", name: sun.name, status: "ready" }];
  const r = teesToMake(list, garments, designs);
  assert.equal(r.made, 0);
  assert.deepEqual(r.publish.map((t) => t.design._id), ["d1"]);
  assert.deepEqual(r.todo.map((t) => t.name), [moon.name]); // (never made twice)
});

test("a tee in the shop, or taken out of it on purpose, counts as made; a deleted one frees its name", () => {
  const list = readTeeList(LIST, ["f.png"]);
  const [sun, moon] = list.tees;
  const designs = [
    { garmentType: "oversized-tee", name: sun.name, status: "published" },
    { garmentType: "oversized-tee", name: moon.name, status: "ready", publishedAt: "2026-11-30" },
  ];
  const r = teesToMake(list, garments, designs);
  assert.equal(r.made, 2);
  assert.equal(r.publish.length, 0);
  const gone = teesToMake(list, garments, [{ garmentType: "oversized-tee", name: sun.name, status: "removed" }]);
  assert.equal(gone.made, 0);
  assert.equal(gone.todo.length, 2);
});
