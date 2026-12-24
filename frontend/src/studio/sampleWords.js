// studio/sampleWords.js (24 Dec 2026)
//
// Words the design room puts on the tee only as an example ("YOUR TEXT", "TEAM NAME", "PLAYER", "07") and that the
// customer has not changed yet. Review used to say "all good" about them and they could be ordered, and a custom tee
// can't come back for the words on it. Now Review lists them, and Add to cart / Buy now asks once (DesignRoomPage).
// The templates mark their own examples with sample: true (designTemplates.js); a line that is fine to print as it is
// ("BIRTHDAY SQUAD") is not marked.
import { TEMPLATES } from "./designTemplates";
import { NAME_MAX, NUMBER_MAX, filled, playerLabel } from "./teamOrder";

const plain = (t) => String(t || "").replace(/\s+/g, " ").trim().toLowerCase();
const isNumber = (t) => /^\d+$/.test(plain(t));

const EXAMPLES = TEMPLATES.flatMap((t) => t.items.filter((i) => i.sample).map((i) => i.text));
// ("Add a heading" and the curved / vertical lines, "Add a small line", and the Assistant's name place)
const WORDS = new Set(["YOUR TEXT", "your text here", "NAME", ...EXAMPLES.filter((t) => !isNumber(t))].map(plain));
const NUMBERS = new Set(EXAMPLES.filter(isNumber).map(plain));

export const isSampleWord = (t) => WORDS.has(plain(t));
// (a number only where the template put one, a player's number: a "10" typed as ordinary words is the customer's own)
export const isSampleNumber = (t) => NUMBERS.has(plain(t));
export const isSampleText = (el) => el?.type === "text" && (isSampleWord(el.text) || (el.role === "number" && isSampleNumber(el.text)));

// a player row that is only the example from the tee ("PLAYER 07"), nothing of it typed by the customer
export const isSampleRow = (p) => isSampleWord(p?.name) && (!plain(p.number) || isSampleNumber(p.number));

// The first row of a new player list: the name and number typed on the tee, but never the example ones.
export function firstRow(elements, size) {
  const typed = (role) => elements.find((e) => e.type === "text" && e.role === role);
  const own = (el, max) => (el && !isSampleText(el) ? String(el.text || "").trim().slice(0, max) : "");
  return { name: own(typed("name"), NAME_MAX), number: own(typed("number"), NUMBER_MAX), size };
}

// A pasted list goes after the rows the customer filled in; an empty or example row makes way for it.
export const rowsBeforePaste = (players) => players.filter((p) => filled(p) && !isSampleRow(p));

/**
 * The example words that would be printed if this was ordered now.
 * @param teamMode  each person's own name / number: the tee's name and number are swapped for each player's, so
 *                  those two are not asked about; the player rows are looked at instead
 * @returns [{ text, elId }] | { text, playerId } — each words once (a team name on the chest and back is one)
 */
export function sampleWordsLeft(elements, { teamMode = false, players = [] } = {}) {
  const out = [];
  for (const el of elements) {
    if (!isSampleText(el) || (teamMode && el.role)) continue;
    if (!out.some((o) => plain(o.text) === plain(el.text))) out.push({ text: String(el.text).replace(/\s+/g, " ").trim(), elId: el.id });
  }
  if (teamMode) for (const p of players) if (filled(p) && isSampleWord(p.name)) out.push({ text: playerLabel(p), playerId: p.id });
  return out;
}

// "“TEAM NAME”", "“TEAM NAME” and “07”"
export const sampleList = (left) => {
  const w = left.map((s) => `“${s.text}”`);
  return w.length < 2 ? w.join("") : `${w.slice(0, -1).join(", ")} and ${w.at(-1)}`;
};
