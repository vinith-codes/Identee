// studio/ChatText.jsx — an Assistant answer laid out: paragraphs, lists, bold words (8 Dec 2026, free chat).
// Only text nodes and plain tags: what the AI writes is never read as HTML.
import { isRich, textBlocks } from "./replyBlocks";

const Line = ({ parts }) => parts.map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>));

export default function ChatText({ text }) {
  if (!isRich(text)) return text;
  return (
    <div className="dr-rich">
      {textBlocks(text).map((b, i) => {
        if (b.kind === "ul")
          return (
            <ul key={i}>
              {b.items.map((it, j) => (
                <li key={j}>
                  <Line parts={it} />
                </li>
              ))}
            </ul>
          );
        if (b.kind === "ol")
          return (
            <ol key={i} start={b.start}>
              {b.items.map((it, j) => (
                <li key={j}>
                  <Line parts={it} />
                </li>
              ))}
            </ol>
          );
        return (
          <p key={i}>
            {b.lines.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                <Line parts={l} />
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
