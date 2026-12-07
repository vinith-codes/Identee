// studio/replyBlocks.js — the Assistant's answer as blocks the chat can lay out (8 Dec 2026, free chat)
//
// The Assistant now answers anything like ChatGPT, so a reply can be a few paragraphs, a list or a numbered list with a
// few **bold** words. This reads that plain text into blocks — nothing is ever turned into HTML, so whatever the AI
// writes is only ever shown as text.
//
//   textBlocks("Hi!\n\n- one\n- two\n\n1. a\n2. b")
//   → [{ kind: "p", lines: [[{ text: "Hi!" }]] }, { kind: "ul", items: [[…], […]] }, { kind: "ol", start: 1, items: […] }]

const BULLET = /^\s*(?:[-*•–])\s+(.*)$/;
const NUMBER = /^\s*(\d{1,3})[.)]\s+(.*)$/;

/** "a **big** win" → [{ text: "a " }, { text: "big", bold: true }, { text: " win" }] (a lone ** stays as it is). */
export function inlineParts(line) {
  const s = String(line ?? "");
  const out = [];
  // (a star inside is fine: "**91* off 79 balls**", a not-out score — 8 Dec 2026, the first real answer)
  const re = /\*\*(?!\s)(.+?)\*\*/g;
  let at = 0;
  for (const m of s.matchAll(re)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push({ text: m[1], bold: true });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out.length ? out : [{ text: "" }];
}

/** The reply as paragraphs (their lines kept), bullet lists and numbered lists. */
export function textBlocks(text) {
  const rows = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let cur = null;
  const close = () => {
    if (cur) blocks.push(cur);
    cur = null;
  };
  for (const raw of rows) {
    const row = raw.replace(/\s+$/, "");
    if (!row.trim()) {
      close();
      continue;
    }
    const b = row.match(BULLET);
    const n = !b && row.match(NUMBER);
    if (b) {
      if (cur?.kind !== "ul") {
        close();
        cur = { kind: "ul", items: [] };
      }
      cur.items.push(inlineParts(b[1]));
    } else if (n) {
      if (cur?.kind !== "ol") {
        close();
        cur = { kind: "ol", start: Number(n[1]) || 1, items: [] };
      }
      cur.items.push(inlineParts(n[2]));
    } else if ((cur?.kind === "ul" || cur?.kind === "ol") && /^\s{2,}\S/.test(raw) && cur.items.length) {
      // an indented line under a list item continues that item
      cur.items[cur.items.length - 1].push({ text: " " }, ...inlineParts(row.trim()));
    } else {
      if (cur?.kind !== "p") {
        close();
        cur = { kind: "p", lines: [] };
      }
      cur.lines.push(inlineParts(row.trim()));
    }
  }
  close();
  return blocks;
}

/** Whether the text needs more than one plain line (the chat keeps a one-liner exactly as before). */
export const isRich = (text) => {
  const b = textBlocks(text);
  return b.length > 1 || b.some((x) => x.kind !== "p" || x.lines.length > 1 || x.lines.some((l) => l.some((p) => p.bold)));
};
