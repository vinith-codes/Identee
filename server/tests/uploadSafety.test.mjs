// (14 Dec 2026) Uploads can't become web pages on our server: a stored file's ending never comes straight from the
// name the browser sent, and every file is served with "nosniff" (the browser never guesses a page).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import express from "express";
import { safeExt, uploadFile, UPLOADS_DIR, deleteStoredFile } from "../utils/imageStorage.js";
import { uploadsRouter } from "../utils/uploadsServer.js";

process.env.FILE_STORAGE = "local"; // this test keeps files on this computer only

test("safeExt: only safe endings; a web page, script or unknown ending becomes .bin", () => {
  assert.equal(safeExt("photo.JPG"), ".jpg");
  assert.equal(safeExt("clip.mkv"), ".mkv");
  assert.equal(safeExt("print.zip"), ".zip");
  for (const bad of ["x.html", "x.htm", "x.svg", "x.js", "x.xhtml", "x.php", "noending", "", ".env"]) assert.equal(safeExt(bad), ".bin", bad);
});

test("uploadFile: the type decides the ending, never the browser's file name", async () => {
  const made = [];
  try {
    const asVideo = await uploadFile(Buffer.from("<html><script>alert(1)</script></html>"), "video/avi", "zz-safety-test", "x.html");
    made.push(asVideo.url);
    assert.match(asVideo.url, /\.avi$/);
    const jfif = await uploadFile(Buffer.from("jpeg bytes"), "image/jfif", "zz-safety-test", "x.html");
    made.push(jfif.url);
    assert.match(jfif.url, /\.jpg$/);
    const unknown = await uploadFile(Buffer.from("<html></html>"), "text/html", "zz-safety-test", "x.html");
    made.push(unknown.url);
    assert.match(unknown.url, /\.bin$/);
  } finally {
    for (const u of made) await deleteStoredFile(u);
    fs.rmSync(path.join(UPLOADS_DIR, "zz-safety-test"), { recursive: true, force: true });
  }
});

test("uploads are served with nosniff", async () => {
  const dir = path.join(UPLOADS_DIR, "zz-safety-test");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "a.bin"), "<html><script>alert(1)</script></html>");
  const app = express();
  app.use("/uploads", uploadsRouter());
  const server = app.listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/uploads/zz-safety-test/a.bin`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.doesNotMatch(res.headers.get("content-type") || "", /html/);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
