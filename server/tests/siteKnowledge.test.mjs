// The Assistant's website guide (data/siteKnowledge.js, 8 Dec 2026): the same policy numbers as the policy pages, the
// live Shop / Wall switches and contact details, and it reaches both brains' prompts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { POLICY_RULES, siteGuide } from "../data/siteKnowledge.js";
import { buildPrompt } from "../services/assistantBrain.js";

test("the guide's policy numbers are the policy pages' own (policyRules.js RULES)", () => {
  const page = readFileSync(new URL("../../frontend/src/utils/policyRules.js", import.meta.url), "utf8");
  const block = page.match(/const RULES = \{([\s\S]*?)\};/)?.[1];
  assert.ok(block, "RULES found in policyRules.js");
  const onPage = Object.fromEntries([...block.matchAll(/(\w+):\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(onPage, POLICY_RULES);
});

test("the guide covers the questions customers ask, with the policy numbers in it", () => {
  const g = siteGuide({});
  for (const w of ["CANCELLING", "REFUNDS", "DELIVERY", "TRACKING", "PAYMENT", "Razorpay", "cash on delivery", "6-digit code", "DESIGN ROOM", "TEAM AND GROUP", "SIZES", "DTF", "CONTACT US"]) assert.match(g, new RegExp(w), w);
  for (const v of Object.values(POLICY_RULES)) assert.ok(g.includes(v), v);
  // what the site does NOT offer is said plainly, so it is never promised
  assert.match(g, /NOT OFFERED[^\n]*outside India[^\n]*bulk[^\n]*gift wrapping[^\n]*commission/);
  assert.match(g, /don't invent a GSM or fabric/);
});

test("closed Shop / Wall: never sent there; open: explained; contact details as set", () => {
  const closed = siteGuide({ shopOpen: false, wallOpen: false });
  assert.match(closed, /SHOP YOUR IDENTEE[^.]*NOT open/);
  assert.match(closed, /WALL is NOT open/);
  assert.match(closed, /CONTACT US \(\/contact-us\): the Contact us page\./);
  const open = siteGuide({ shopOpen: true, wallOpen: true, email: "hello@identee.co.in", phone: "+91 90000 00000", whatsapp: "+91 90000 00001" });
  assert.match(open, /SHOP YOUR IDENTEE[^.]*is OPEN/);
  // Shop tees are made to order: never the 1–2 day dispatch of stocked products, and no size exchange (the owner's answer, 24 Dec 2026)
  assert.match(open, /Shop tees are printed when ordered[^.]*not the 1–2 days of stocked products\. A Shop tee can't be exchanged for another size/);
  assert.match(open, /PRODUCTS KEPT IN STOCK \(not Shop your IDENTEE tees\): exchanged/);
  assert.match(open, /THE WALL \(\/wall\) is OPEN/);
  assert.match(open, /email hello@identee\.co\.in, phone \+91 90000 00000, WhatsApp \+91 90000 00001/);
});

test("the guide goes into the brain's prompt (and the old one-line pointer when there is none)", () => {
  const withGuide = buildPrompt({ said: "how do refunds work?", guide: siteGuide({}) });
  assert.match(withGuide, /Website guide/);
  assert.match(withGuide, /REFUNDS: online payments/);
  assert.match(buildPrompt({ said: "hi" }), /point them to Refunds & Cancellations/);
});
