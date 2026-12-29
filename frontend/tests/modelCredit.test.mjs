// (30 Dec 2026) the owner had the 3D model's link taken out of the design room. The models are free only while their
// makers are named (CC BY 4.0), so the footer of every shop page must keep naming all of them.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { TEE_MODELS } from "../src/studio/teeModel.js";

const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("the design room shows no model link; the footer names every maker, the licence and that the models were changed", () => {
  assert.doesNotMatch(read("studio/DesignRoomPage.jsx"), /credit\.(href|text)|dr-credit/);
  const footer = read("components/SiteFooter.jsx");
  for (const maker of ["ap-school", "Tabbuso", "Ikal.Ichwan", "kanesk06"]) assert.ok(footer.includes(`by ${maker}</a>`), maker);
  for (const m of ["oversized", "regular", "collarCrop"]) {
    assert.ok(footer.includes(`TEE_MODELS.${m}.credit.href`), m);
    assert.match(TEE_MODELS[m].credit.href, /^https:\/\/sketchfab\.com\/3d-models\//);
  }
  assert.match(footer, /adapted and used under/);
  assert.match(footer, /creativecommons\.org\/licenses\/by\/4\.0/);
  assert.match(read("apps/shopRoutes.jsx"), /<SiteFooter \/>/);
});
