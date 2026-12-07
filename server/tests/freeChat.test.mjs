// Chat like ChatGPT about IDENTEE (8 Dec 2026): every message about the website, our products, orders and designing
// gets a full answer from the site's own facts; anything unrelated one kind line. Room for a full answer, its layout
// kept, and the chat remembered at more length.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brainReply, cleanBrainAnswer } from "../services/assistantBrain.js";
import { cleanChatAnswer, FREE_CHAT_RULE, HISTORY_TEXT_MAX, REPLY_MAX } from "../services/aiChatService.js";
import { readLoose } from "../services/aiTextService.js";

const areas = [{ key: "centre-front", label: "Centre front", free: true }];
const styles = ["Cartoon"];

test("both brains: everything about IDENTEE answered fully, anything else one kind line (the owner, 8 Dec 2026)", () => {
  for (const f of ["../services/assistantBrain.js", "../services/aiChatService.js"]) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.doesNotMatch(src, /steer back to their design/, f);
    assert.match(src, /FREE_CHAT_RULE,/, f);
  }
  assert.match(FREE_CHAT_RULE, /answer EVERY such message fully/);
  assert.match(FREE_CHAT_RULE, /NOT about IDENTEE[^.]*do not answer it/);
  assert.match(FREE_CHAT_RULE, /never guess/); // shop facts stay exact
  assert.match(FREE_CHAT_RULE, /14416/); // a caring answer for someone low, even off topic
});

test("a long answer is kept, with its paragraphs and lists (up to REPLY_MAX)", () => {
  const long = `Intro **bold**.\n\n- one\n- two\n\n\n\n1. a\n2. b\n${"x".repeat(5000)}`;
  for (const r of [cleanBrainAnswer({ reply: long, steps: [] }, { areas, styles }), cleanChatAnswer({ reply: long }, { areas, styles })]) {
    assert.equal(r.reply.length, REPLY_MAX);
    assert.ok(r.reply.startsWith("Intro **bold**.\n\n- one\n- two\n\n1. a"), "lines kept, 3+ empty lines made one");
  }
  assert.ok(REPLY_MAX >= 2500 && HISTORY_TEXT_MAX >= 1000);
});

test("plain words from Google instead of JSON still become the answer (8 Dec 2026: 'stressed about my exams')", () => {
  assert.deepEqual(readLoose('{"reply":"hi","steps":[]}'), { reply: "hi", steps: [] });
  assert.deepEqual(readLoose('```json\n{"reply":"hi"}\n```'), { reply: "hi" });
  assert.deepEqual(readLoose('Sure! {"reply":"hi","chips":[]} hope that helps'), { reply: "hi", chips: [] });
  const words = "Exam stress is really common.\n\n- take short breaks\n- sleep well";
  assert.deepEqual(readLoose(words), { reply: words });
  assert.deepEqual(readLoose("I {love} you"), { reply: "I {love} you" });
  assert.throws(() => readLoose("   "));
  // the cleaned answer: the words, no steps
  const r = cleanBrainAnswer(readLoose(words), { areas, styles });
  assert.equal(r.reply, words);
  assert.deepEqual(r.steps, []);
});

test("the test brain: a question about IDENTEE gets a full answer, anything else one line — no steps either way", async () => {
  process.env.AI_CHAT_PROVIDER = "mock";
  for (const message of ["What is DTF printing?", "how does sign-in work?", "write a short wish for my amma", "hi", "what is the Wall?"]) {
    const r = await brainReply({ message, history: [], areas, styles, sheets: [], facts: {} });
    assert.deepEqual(r.steps, [], message);
    assert.match(r.reply, /full answer/, message);
    assert.match(r.reply, /\n- /, message);
  }
  for (const message of ["who won the world cup in 2011", "explain photosynthesis simply", "suggest a good movie"]) {
    const r = await brainReply({ message, history: [], areas, styles, sheets: [], facts: {} });
    assert.deepEqual(r.steps, [], message);
    assert.match(r.reply, /here for IDENTEE/, message);
    assert.doesNotMatch(r.reply, /\n/, `${message}: one line`);
  }
  const wish = await brainReply({ message: "write a short wish for my amma", history: [], areas, styles, sheets: [], facts: {} });
  assert.ok(wish.chips.includes("Put this on a tee"));
  // design requests still make designs
  const lion = await brainReply({ message: "draw a lion on the front", history: [], areas, styles, sheets: [], facts: {} });
  assert.ok(lion.steps.length > 0);
});
