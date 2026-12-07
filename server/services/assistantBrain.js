// services/assistantBrain.js — the Assistant v2 brain (7 Nov 2026, docs/ASSISTANT_V2_PLAN.md)
//
// Every message the customer types is read by Google's text AI together with the tee as it is now, the chat so far,
// its memory note, the shop facts and the concept sheets of this chat. It answers in plain words and with a LIST OF
// STEPS the page runs one after another: ask a question (with suggested answers), make a concept sheet (three numbered
// whole-tee concepts), develop picked concepts into real artwork, draw a picture straight away, change the tee, write
// slogans, open a built-in helper, undo. It never spends a picture itself — the page calls the picture endpoints.
//
// The old brain (aiChatService.js, one tool per message, plan cards) stays for the current page until the v2 chat
// screen replaces it.
//
//   AI_CHAT_MODEL       optional, defaults to gemini-flash-latest (shared with aiChatService)
//   AI_CHAT_PROVIDER    "mock": keyword answers, no Google call (for testing the whole room without cost)
//   AI_CHAT_THINKING    optional: "low" | "medium" | "high" — asks the text model to think before answering
import { askJson, askJsonWithImage, aiTextConfigured, AREA_WORDS_RULE } from "./aiTextService.js";
import { aiAreas, spotWhereOf } from "../data/printPositions.js";
import { chatModel, MENU_ITEMS, TONES, FOLD_AT, MEMORY_MAX, FREE_CHAT_RULE, REPLY_MAX, HISTORY_TEXT_MAX, EARLIER_TEXT_MAX } from "./aiChatService.js";

const mock = () => process.env.AI_CHAT_PROVIDER?.trim() === "mock";
export const brainConfigured = () => mock() || aiTextConfigured();
export const thinkingLevel = () => {
  const v = process.env.AI_CHAT_THINKING?.trim().toLowerCase();
  return ["low", "medium", "high"].includes(v) ? v : null;
};

export const STEP_TYPES = ["ask", "concepts", "develop", "match", "draw", "edit", "slogans", "menu", "undo", "team", "size", "orders", "reorder", "email", "group", "photos"];
// (17 Nov 2026) several photos in one message: up to 6; each made one of these ways (the one-photo abilities)
export const MAX_PHOTOS = 6;
export const PHOTO_JOBS = ["photo", "copy", "art", "inspired"];
export const SIZE_WHO = ["men", "women", "kids"];
// (21 Nov 2026) "sleeve" is the left sleeve (or the one sleeve print); "sleeve2" the right sleeve when both carry prints
export const PIECES = ["front", "back", "sleeve", "sleeve2"];
const TEAM_ON = ["front", "back", "sleeve"]; // where a team's names and numbers can go
export const MAX_STEPS = 6;
export const CONCEPTS_PER_SHEET = 3;

const clip = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const lines = (v, n) => String(v ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);

/**
 * "3, 6 and 9" / "the second one" / "1-3" / "all" → concept numbers (1-based), in the order said, no repeats.
 * @param text   what the customer typed
 * @param max    how many concepts exist (numbers above it are dropped)
 */
export function parsePicks(text, max = 12) {
  const t = String(text || "").toLowerCase();
  if (!t.trim()) return [];
  if (/\b(all|every one|all of them)\b/.test(t)) return Array.from({ length: Math.min(max, 12) }, (_, i) => i + 1);
  const words = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, fifth: 5, "5th": 5, sixth: 6, "6th": 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: max };
  const out = [];
  const add = (n) => {
    if (Number.isInteger(n) && n >= 1 && n <= max && !out.includes(n)) out.push(n);
  };
  // ranges first ("1-3", "4 to 6")
  for (const m of t.matchAll(/\b(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\b/g)) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a <= b && b - a < 12) for (let n = a; n <= b; n++) add(n);
  }
  for (const m of t.replace(/\b\d{1,2}\s*(?:-|–|to)\s*\d{1,2}\b/g, " ").matchAll(/(?<![\d.])(\d{1,2})(?![\d.%:])/g)) add(Number(m[1]));
  // "the second one", "first and third" — only when no digit was said (so "size 2" isn't a pick is the caller's job)
  if (!out.length) for (const [w, n] of Object.entries(words)) if (new RegExp(`\\b${w}\\b`).test(t)) add(n);
  return out;
}

/** Is this message a bare pick ("2", "3 and 6", "the second one")? The page may answer it without the brain. */
export const isBarePick = (text, max) => {
  const t = String(text || "").trim().toLowerCase();
  if (!t || t.length > 40) return false;
  const picks = parsePicks(t, max);
  if (!picks.length) return false;
  return /^(the\s+)?(\d{1,2}|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|all)(\s*(,|and|&|\+|or|,\s*and)\s*(\d{1,2}|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last))*(\s*(one|ones|please|pls|suit me|suits me|is good|are good|looks? good))?[.! ]*$/.test(t);
};

/**
 * @param message  what the customer typed now
 * @param history  latest messages, oldest first: [{ who: "customer"|"assistant", text }]
 * @param earlier  older messages not in the memory note yet
 * @param memory   the chat's memory note
 * @param design   the tee now (studio/aiOps.js describeDesign)
 * @param facts    what the page shows: garment, teeColour, size, sizes, price, picturesLeft, loggedIn …
 * @param areas    print areas [{ key, label, free }]; styles: picture style names
 * @param sheets   concept sheets made in this chat, oldest first: [{ n, brief, concepts: [{ n, title }], developed: [n] }]
 * @returns {Promise<{ reply, steps, chips, memory? }>}
 */
// photos (17 Nov 2026): several pictures with this message (or still waiting from the last one, photosEarlier):
// [{ url, about, image?: { data, mime } }] — the images (small copies) are shown to the model so it can look at all
// of them together; photoStyles: the art styles a photo can be redrawn in
// attached (21 Nov 2026): { url, about, image?, earlier? } — one picture; its image (a small copy) is shown to the model
// too, so it can see what the picture is (a whole tee to make one like, a logo, a photo). earlier: it was sent with an
// earlier message and is not used yet, so the customer's answer is about it.
// guide (8 Dec 2026): the website in plain words (data/siteKnowledge.js siteGuide) — policies, how the site works,
// the live Shop/Wall switches and the contact details — so every question about IDENTEE gets a real answer
export async function brainReply({ message, history = [], earlier = [], memory = "", design = {}, facts = {}, areas = [], styles = [], sheets = [], attached = null, logo = null, profile = "", photos = [], photosEarlier = false, photoStyles = [], guide = "" }) {
  const said = clip(message, 2000);
  const many = (Array.isArray(photos) ? photos : []).slice(0, MAX_PHOTOS);
  const ctx = { areas, styles, sheets, design, photoCount: many.length > 1 ? many.length : 0, photoStyles, picture: Boolean(attached) && many.length < 2 };
  const prompt = () => buildPrompt({ said, history, earlier, memory, design, facts, areas, styles, sheets, attached, logo, profile, photos: many.length > 1 ? many : [], photosEarlier, photoStyles, guide });
  const images = many.length > 1 ? many.map((p) => p.image).filter((im) => im?.data) : attached?.image?.data ? [attached.image] : [];
  const [raw, folded] = await Promise.all([
    mock()
      ? mockBrain(said, ctx, facts, history, { attached, logo, photos: ctx.photoCount })
      : images.length
        ? askJsonWithImage(prompt(), images, 0.7, chatModel(), { timeoutMs: 45_000, plainAs: "reply" })
        : askJson(prompt(), 0.7, chatModel(), { thinking: thinkingLevel(), timeoutMs: 40_000, plainAs: "reply" }),
    earlier.length >= FOLD_AT ? foldNote(memory, earlier, profile).catch(() => null) : null,
  ]);
  const answer = cleanBrainAnswer(raw, ctx);
  // the chat's note, and the customer's profile for later visits (round 5, 8 Nov 2026), when the fold made them
  return { ...answer, ...(folded?.note ? { memory: folded.note } : {}), ...(folded?.profile ? { profile: folded.profile } : {}) };
}
export const PROFILE_MAX = 400;

const asLines = (list, n = HISTORY_TEXT_MAX) => list.map((h) => `${h.who === "customer" ? "Customer" : "Assistant"}: ${clip(h.text, n)}`).join("\n");

async function foldNote(memory, earlier, profile = "") {
  if (mock()) {
    const said = earlier.filter((h) => h.who === "customer").map((h) => h.text).join(" / ");
    return { note: clip(`${memory ? `${memory} ` : ""}MOCK NOTE: ${said}`, MEMORY_MAX), profile: clip(`${profile ? `${profile} ` : ""}MOCK PROFILE: ${said}`, PROFILE_MAX) };
  }
  const out = await askJson(
    [
      "You keep the notes for the IDENTEE design assistant (an Indian custom t-shirt shop). Below are the note so far, the customer's profile so far, and the next part of the chat with a customer.",
      `Write the updated note: at most ${MEMORY_MAX - 200} characters, short plain sentences in English. Keep what matters for designing and ordering their tee: what they want, the occasion, names, words, dates and numbers to print, colours, styles, concepts they picked or turned down, answers they gave to questions, decisions made, questions still open. Also, in a few words, any other topic they are talking about (so a follow-up still makes sense). Leave out greetings. Never invent anything.`,
      `Write the updated profile too: at most ${PROFILE_MAX - 100} characters about this customer for their NEXT visits — who they are (a cafe owner, a college student, a team captain …), the styles, colours and tee colours they like, what they turned down, their language (English / Tamil / Tanglish). Lasting facts only, nothing about today's particular tee. Keep what was in the profile unless the chat contradicts it.`,
      'Answer with ONE JSON object and nothing else: {"note": string, "profile": string}.',
      "The note so far: " + (memory ? JSON.stringify(memory) : "(none)"),
      "The profile so far: " + (profile ? JSON.stringify(profile) : "(none)"),
      "The next part of the chat:\n" + asLines(earlier),
    ].join("\n"),
    0.2,
    chatModel(),
  );
  const note = clip(out?.note, MEMORY_MAX) || null;
  return note ? { note, profile: clip(out?.profile, PROFILE_MAX) || null } : null;
}

export function buildPrompt({ said, history = [], earlier = [], memory = "", design = {}, facts = {}, areas = [], styles = [], sheets = [], attached = null, logo = null, profile = "", photos = [], photosEarlier = false, photoStyles = [], guide = "" }) {
  const past = asLines(history.slice(-14));
  return [
    "You are the IDENTEE Assistant: a thoughtful, creative t-shirt designer inside the design room of IDENTEE, an Indian custom t-shirt shop (identee.co.in). The customer talks to you the way they would talk to ChatGPT: in their own words, in any language. You design the whole tee with them.",
    "FIRST THINK: read the new message, the tee as it is now, the chat so far, the notes and the facts. Work out exactly what they mean and everything it needs. THEN ACT: answer with ONE JSON object and nothing else:",
    '{"reply": string, "steps": array, "chips": array}',
    "reply: what you say, in the customer's language (English, Tamil, Tanglish or a mix — match how they wrote). Warm and clear. When you make moves on the tee: short, 1 to 3 sentences — say what you are doing or asking. When they ask about IDENTEE, the website, an order, our products or their design, want advice, an explanation or words for a tee (a wish, a caption, a message, a translation): answer it fully, the way ChatGPT would — as long as the answer needs (usually under 200 words, more only when they ask for detail), in short paragraphs; use \"- \" bullet lines or \"1.\" numbered lines for lists and **bold** for a few key words, nothing else (no headings, no tables, no links other than the shop's own pages). Never mention JSON, steps, tools, ids, prompts or models.",
    "steps: the moves to make now, in order (0 to " + MAX_STEPS + "). The page runs them one after another and the tee updates as it goes. Kinds:",
    '- {"type":"ask","question": string,"options": [2 to 4 short suggested answers]} — a question you need answered BEFORE you can continue. Only for what you truly cannot guess: a name, number or date to print, whose photo, which of two prints to replace, the fest/team/company name when the design is built around it. One question per message (two very short ones at most, in the same "question"). An ask must be the LAST step. Never ask what the chat, notes or tee already tell you. If the brief is enough to make something, make it first and ask after, in the reply.',
    '- {"type":"concepts","brief": string,"logo": true|false,"reference": true|false,"inspired": true|false,"concepts": [exactly ' + CONCEPTS_PER_SHEET + ' objects {"title": up to 5 words,"front": what is printed on the front (null if nothing),"back": the back print (null if nothing),"sleeve": the sleeve print — the LEFT sleeve when both sleeves are printed (null if nothing),"sleeve2": the RIGHT sleeve print, only when the two sleeves carry DIFFERENT prints (else null),"colours": the main ink colours,"style": one of the picture styles}]} — reference: true only for tees made from the customer\'s picture of a whole tee, and inspired: true when they are NEW designs inspired by it rather than a copy (see the picture rules below). Each print says WHERE and HOW BIG it goes, in its own text ("small left-chest badge", "large centre-front artwork", "full-back lettering", "small sleeve logo", and where the tee offers them "small nape logo", "a line of words on the chest line", "small lower-left hit", "words across the lower back"): the page places and sizes it from those words. logo: true when the tees should carry the customer\'s own logo / artwork (they attached one, or one is on file, and they want it used): then say "logo" in the prints that use it. THE NORMAL ANSWER to any design or picture request: designs, ideas, options, "make me a tee for…", a complete design, AND a single picture ("a lion on the front", "a skull on the back"). The page draws ONE picture showing the three tees numbered 1, 2, 3 (front, back, sleeve) and the customer picks. For a single picture request, the three are three really different takes on THAT picture on THAT area (e.g. a fierce realistic lion, a bold mascot lion, a minimal line lion), the other areas null. Make the three really different from each other and specific to the brief, the tee colour and everything they said. Prints with words must include the exact words, in quotes; lettering without its words ("stencil typography", "a slogan", "coordinates") is never enough — give the words or say "no words". "More options" = another concepts step with three new ones (numbering continues from the sheets listed below). "basis": "tee" (optional) — when the three concepts are versions of the picture ALREADY ON THE TEE ("show this in 3 colourways", "variations of this", "the same in other styles"): the page sends that picture as the reference; each concept then says what changes (the ink colours, the style) and what stays.',
    '- {"type":"develop","picks": [concept numbers],"sheet": the sheet number they are on,"pieces": ["front","back","sleeve"] or a subset or null for all the pieces that concept has,"change": string|null} — when they choose concepts by number or words ("3 and 6", "the second one", "I like 2 but only the front"). Numbers refer to the sheets listed below (sheet 1 has concepts 1-3, sheet 2 has 4-6 …). The page draws the real artwork pieces from the sheet and puts the first pick on the tee. change: a change they want in that concept\'s artwork as it is drawn ("2 but with the text in gold", "2 with the logo bigger", "3 in blue") — in English, null when none. A change INSIDE the artwork (its colours, the words drawn in it, its style) goes in change ONLY — never also as an edit step, because the words in a drawn picture are not text items on the tee. A change to the tee itself (its colour, the size or place of a print) is an edit step after the develop step instead. Mixing concepts ("the front of 1 with the back of 3"): one develop step per concept, each with only its pieces.',
    '- {"type":"match","piece":"back"|"sleeve"|"front","brief": string} — a companion piece drawn FROM the picture already on the tee ("make a matching back", "a sleeve print to go with this"): same style, line quality and ink colours. brief: what the new piece shows, in English, words to print included (a back often carries the name or slogan large). Only when the tee already has a picture (see The tee now); else use concepts.',
    '- {"type":"team","players": [{"name": string,"number": string|null}],"namesOn": "back"|"front"|"sleeve","numbersOn": "back"|"front"|"sleeve"|null} — one tee per person with their own name (and number) when they list people ("Arun, Priya, Karthik", "Arun 7, Priya 10 …", a pasted list): the page adds a name slot (and a number slot) on those areas and a tee for each. Keep the names exactly as written. Up to 99. The design itself (pictures, team name) goes in the other steps as usual.',
    '- {"type":"draw","subject": string,"area": print area key,"style": one of the picture styles} — the SHORTCUT, only when they clearly want one picture drawn straight away without choosing: "just draw it", "quickly", "one picture", "another one like this", "draw it now", or a lettering/text-art request. subject: the picture only, every detail they gave, in English (words to print inside the picture included). Pick the area and style yourself from what they said and what is free. Up to 3 draw steps in one message (one per area).',
    '- {"type":"edit","message": string} — change what is on the tee: add or change text, colours, fonts, size, position, curve, delete, duplicate, the tee colour, restyle. message: their request as one clear instruction in English, naming the exact element and area. One edit step per change.',
    '- {"type":"slogans","about": string,"tone": ' + JSON.stringify(TONES) + " or null} — slogans, quotes, captions, words to print.",
    '- {"type":"menu","item": ITEM} — open a built-in helper: ' + JSON.stringify(MENU_ITEMS),
    '- {"type":"undo"} — take the last move back ("undo", "go back", "no, revert that").',
    '- {"type":"size","who":"men"|"women"|"kids"|null,"heightCm": number|null,"weightKg": number|null} — the size finder, right in the chat, filled in with what they told you ("what size for me?", "I am 5 ft 8 and 70 kg", "size for my 8 year old"). Convert feet and inches to cm and pounds to kg; null for what they did not say. Never pick a size yourself: the finder reads this tee\'s own size chart.',
    '- {"type":"orders"} — show their own orders as cards (status, track, ask to cancel, order again): "where is my order", "cancel my order", "my orders". You may say the status in words from facts.orders, but you never cancel or change an order yourself: the card has the buttons.',
    '- {"type":"reorder","order": the order number or null,"colour": a tee colour from teeColours or null} — a tee they ORDERED before, opened again as a new design to order ("order my last tee again", "same tee again in blue", "repeat VF-2026-0076"). order null = their latest order with their own design; colour only when they want another tee colour. For the tee on screen (not ordered yet), a colour change is an edit step instead.',
    '- {"type":"email"} — email them the design that is on the tee, with a picture and a link that opens it again ("email me this", "send it to my mail", "I will finish later"). Only when the tee has something on it.',
    '- {"type":"group"} — one link for their group: friends open it, vote for a concept and fill in their name, size and number, and the tees fill themselves ("let my friends vote", "collect sizes from my team", "group link", "ask the class which one"). Good to offer when they are choosing for a team, class or family.',
    "- no steps for questions, small talk, advice, writing help and messages about anything else: answer in reply (ideas in words are fine there).",
    "Choices first: when in doubt between concepts and draw, use concepts — customers like to pick from three. Changing a concept before it is made: \"2 but in gold\" = develop 2 with change; \"show me variations of 2\" / \"2 in other styles\" / \"I like 2 but not sure\" = a new concepts step with three takes on concept 2 (keep what they liked, vary the rest). After a concept is made, changes to what is on the tee are edit steps. Rules: do everything the message asks, in order, in one go (a brief with a front picture, a back name and a sleeve logo = concepts, or draw + edit + edit). When the tee itself answers the question (\"make it look better\" on grey art over a black tee), do not ask — make two concrete improvements (edit steps) and say what you changed. Never spend pictures on guesses: ask instead. If picturesLeft is 0 or loggedIn is false, do not use concepts/develop/draw — say so kindly and help with words. Use the customer's exact names, numbers and words, spelled as they wrote them.",
    "chips: 0 to 4 short follow-ups the customer may want to say next, written as they would type them (\"More options\", \"Put it on the back\", \"Make it darker\"). After a concepts step always include \"More options\". After a draw step always include \"Show me 3 options\" (three takes to choose from). After a develop or match step, offer among the chips: \"See it on other colours\", \"Show 3 colourways\", and \"A matching back\" or \"A matching sleeve\" when that area is free. After an ask, the chips are the options.",
    "Budget: when they say how many tees and what they can spend (\"20 tees, ₹500 each\", \"budget 10,000 for the team\"), work it out from the facts — the price per tee, plus pictureAddOn once per tee when a picture print is on it, shipping as in the facts — and say plainly what fits: the total for what they want, and the cheaper way when it doesn't fit (words-only prints keep the base price; fewer print areas don't change the price). Never invent prices or garments that are not in the facts.",
    "Tee colours: when they ask which colours suit the design, or want to see it on other colours (\"See it on other colours\"), do NOT use a step: in the reply name 2 or 3 colours from facts.teeColours that suit the inks on the tee (good contrast, the mood of the design) and why, in a few words, and make the chips \"See it on <Colour>\" for them. \"See it on <Colour>\" / \"show it on maroon\" = one edit step: change the tee colour to that colour. Changing the tee colour is free.",
    "Shop facts (about IDENTEE and this tee) — use these exactly and never invent other shop facts. Prices are in rupees and include GST: " + JSON.stringify(facts),
    `Today's date: ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })} — use this year for "class of", batch and event years unless the customer gives one.`,
    "Delivery: facts.delivery has the dates already worked out — use them exactly and never count days yourself. \"When will it come?\" → orderToday.arrivesBy (\"order today and it should reach you by about Tue 24 Nov\"). \"I need it by the 28th\" → find the LAST row of orderOn whose arrivesBy is on or before that day and say \"order by <that row's order day>\"; if even today's row is later, say plainly that it is too tight and offer Contact us (/contact-us). More than 10 tees, or a team order: use the team dates. Always say it is an estimate. The full rules are on /shipping-policy.",
    "Sheet feedback: \"Too busy\", \"Too plain\", \"Other colours\", \"More fun\" after a sheet = a new concepts step for the same idea, changed that way (simpler / richer / new ink colours / more playful); say in a few words what you changed.",
    // round 9 (13 Nov 2026): the 💡 Suggest button (the page also drops any step but an ask for it)
    "Suggestions: \"Give me 3 suggestions for my tee\" (the Suggest button) = NO steps — nothing is drawn or changed (this beats the 'make two improvements' rule). Read The tee now, the tee colour, the chat, the notes and the profile; in the reply give 3 short, concrete next moves for THIS tee, each with a few words of why, in 1 to 3 sentences (e.g. your name in gold across the back, the lion a little bigger, the tee in Maroon). Make the chips those same 3, as the customer would say them, under 40 characters (\"Add my name on the back in gold\"). On a blank tee, suggest 3 starting ideas that suit the tee colour, what they told you and the season.",
    "Tamil on the tee: the room has Tamil fonts, so Tamil words can be printed — write them in Tamil letters in the edit step when they ask for Tamil (not Tanglish in English letters, unless they want that).",
    "A message that ends with a spot in brackets, like \"(at this spot of the picture: top right …)\", is about that part of the picture only: keep the spot words in the edit or draw step.",
    guide || "If they ask something the facts don't cover (returns, payment), don't guess: point them to Refunds & Cancellations (/refund-policy) or Contact us (/contact-us).",
    FREE_CHAT_RULE,
    "Print areas: " + JSON.stringify(aiAreas(areas.map((a) => ({ key: a.key, label: a.label, free: a.free !== false, ...spotWhereOf(a) })))) + ". For \"front\" use centre-front and for \"back\" use full-back unless they name another area or that one isn't free. " + AREA_WORDS_RULE + " In an edit step, name the area by its label (\"move the logo to the Back Neck\"). Picture styles: " + JSON.stringify(styles) + "." + (styles.includes("Halftone") ? " \"Halftone\" = a screen-print look whose shading is made of even round ink dots (like an old comic or newspaper print, the tee showing between the dots); use it whenever they ask for halftone, and say the dots are made for printing." : ""),
    "The tee now: " + JSON.stringify(design).slice(0, 6000),
    attached ? pictureRules(attached) : "",
    photos.length > 1 ? photosPrompt(photos, photosEarlier, photoStyles) : "",
    !attached && !photos.length && logo ? "The customer's own logo / artwork is on file from earlier in this chat: concepts may use it (logo: true) when they ask for their logo or brand." : "",
    sheets.length ? "Concept sheets in this chat (oldest first; developed = already made into artwork): " + JSON.stringify(sheets.map((s) => ({ sheet: s.n, brief: clip(s.brief, 120), concepts: (s.concepts || []).map((c) => ({ n: c.n, title: c.title })), developed: s.developed || [] }))) : "No concept sheets yet in this chat.",
    memory ? "Notes from earlier in this chat (the customer's own wishes and answers, keep to them): " + JSON.stringify(clip(memory, MEMORY_MAX)) : "",
    profile ? "What we know about this customer from their earlier visits (use it to suggest, never to assume — they may want something new today): " + JSON.stringify(clip(profile, PROFILE_MAX)) : "",
    earlier.length ? "Earlier messages:\n" + asLines(earlier, EARLIER_TEXT_MAX) : "",
    past ? `The chat so far${memory || earlier.length ? " (the latest messages)" : ""}:\n` + past : "",
    "The customer's new message: " + JSON.stringify(said),
  ]
    .filter(Boolean)
    .join("\n");
}

// One picture from the customer (21 Nov 2026, the owner's live test: a whole tee sent with "design a t-shirt like
// this" came back as logo layouts, and an answer to "how should I use it?" forgot the picture): what it is, and what to
// make from it. The image itself is attached to the request when the server could load it.
// the two buttons for a photo of a whole tee when the words don't say which (21 Nov 2026)
export const TEE_PHOTO_CHOICES = ["Make one like this", "New designs inspired by it"];

export function pictureRules(attached) {
  const seen = attached.image ? " (the image above)" : "";
  const said = clip(attached.about, 200);
  return [
    attached.earlier
      ? `The customer sent a picture${seen} earlier in this chat and it is NOT used yet${said ? ` (they wrote with it: ${JSON.stringify(said)})` : ""}. Their new message is most likely about that picture — an answer to how to use it, or a request built on it. Never fall back to an older topic of the chat instead.`
      : `The customer attached a picture${seen} WITH THIS MESSAGE${said ? ` (their words: ${JSON.stringify(said)})` : ""}.`,
    "Look at the picture and work out what it is before you answer.",
    'A WHOLE T-SHIRT (or other garment) design — a mock-up, a product photo, a tee someone wears: read EVERY print on it (the front, the back, each sleeve, small marks near the collar or the hem), then see which of two things they want. ' +
      'NEW DESIGNS INSPIRED BY IT — "new inspired designs", "inspired by this", "ideas from this", "something in this style", "not a copy": a concepts step with reference: true, inspired: true, logo: false. Three NEW designs, really different from each other, that keep the picture\'s feel: prints in similar places and sizes, the same kind of lettering and brush or texture effects, the same colour mood — but new artwork and new words (the customer\'s own name or words if they gave any, else words that suit the brief). Never its logo or brand words. Each print says what it shows, its place and its size. ' +
      'ONE LIKE IT — "like this", "same as this", "similar", "design a tee like this", "make me this", "copy this": a concepts step with reference: true, inspired: false, logo: false. Concept 1 is that whole tee as close as we can print it: every print in its own words with what it shows (exact words included), its place and its size ("small ID logo on the left chest", "yellow and black brush strokes down the left side of the front, from the chest to near the hem", "IDENTEE in tall letters down the centre of the back with a thin yellow line"). Concepts 2 and 3 keep the same layout and feel with ONE clear twist each (other ink colours, or their own name or words in place of the brand words). Both sleeves printed differently: sleeve = the left one, sleeve2 = the right one. ' +
      // (21 Nov 2026: "stencil typography", "a 3-line manifesto", "coordinates" were printed as those very words)
      'In ALL three concepts, every print with lettering gives its EXACT words in quotes (\'"MADE TO CREATE" in tall letters down the back\'), the same words in every concept that keeps them. Never describe lettering without its words ("typography", "slogan", "tagline", "manifesto", "micro-text", "coordinates", "box logo", "monogram" alone) — the picture would print those words. If a print has no words, say so ("brush strokes, no words"). ' +
      // (21 Nov 2026) a customer can't know what to type: the same two buttons every time
      `When the words do not say which of the two they want (only the picture, "use this", "hmm", "what can you do?") — never guess, and never print the photo of the tee itself as it is: an ask step with the question "Do you want a tee like this one, or new designs inspired by it?" and EXACTLY these options: ${JSON.stringify(TEE_PHOTO_CHOICES)} (the first means ONE LIKE IT, the second NEW DESIGNS INSPIRED BY IT).`,
    "What our printing (DTF transfers pressed on the finished tee) cannot do — change it into the nearest thing we can, and say so in ONE short sentence in the reply: a print running over the collar, a seam or the hem → it stops just short of the edge; a band all the way round a sleeve → a band on the outside of the sleeve; a sewn tag or patch → a small print just above the hem. Leave out the label inside the neck: every IDENTEE tee has its own.",
    'A logo, artwork or a photo to put on the tee as it is, or to build designs around: concepts with logo: true (or an edit step to place it). Redrawn as art (cartoon, sketch …): menu "Photo to art". If you truly cannot tell what they want, ask ONE short question with options.',
  ].join(" ");
}

// (17 Nov 2026) several pictures in one message: what they are, and the two ways to use them — each its own way and
// place (a "photos" step: the one-photo abilities, once per picture), or mixed into one design (a concept sheet)
function photosPrompt(photos, earlier, photoStyles = []) {
  const n = photos.length;
  return [
    `The customer ${earlier ? "sent" : "attached"} ${n} pictures ${earlier ? "with an earlier message (still waiting to be used)" : "WITH THIS MESSAGE"}, numbered 1 to ${n} in the order sent${photos.some((p) => p.image) ? " (the images above, in the same order)" : ""}. Look at ALL of them together with the words and work out exactly what they want. Name them by number and by what they show ("your logo (picture 1)").`,
    'To use the pictures on the tee each in its own way: {"type":"photos","items":[{"photo": number,"job":"photo"|"copy"|"art"|"inspired","areas":[print area keys],"style": string|null,"cutOut": true|false,"change": string|null,"subject": string|null,"design": string|null,"words": [strings],"seen": up to 8 words}]} — one item per picture they want used (leave out pictures they did not ask for). job: photo = the picture printed itself (a logo, a person, a pet, a place), cutOut true to remove its background (free — default for logos and people), false "as it is"; copy = ONLY the printed design on a garment or object in the picture, recreated flat (when they say copy / same design / this tee\'s print) — design: that design in at most 40 words, words: its exact printed words; art = the picture redrawn in one of ' + JSON.stringify(photoStyles) + "; inspired = a NEW design that only takes the look of the picture (subject: what it shows, in English). areas: where each goes; every picture on a DIFFERENT free area unless they said otherwise (logo → a chest area, a big photo → centre-front or full-back). The page shows this as a plan with what it costs and makes nothing until the customer taps Make all.",
    "To MIX pictures into ONE design (\"mix these into one design\", \"combine them\", \"a collage\", \"copy this tee's style using my photo\", \"my dog in the style of this tee\"): a concepts step with logo true and \"photos\": [the picture numbers to use]; each concept says which picture is used for what (\"the dog from picture 2 drawn in the bold style of the tee in picture 1\").",
    "A photo is free; copy, art and inspired are one picture each; a concept sheet is one picture. Never use a picture they did not ask to use, and never make the same picture twice. If what they want is not clear from the words and the pictures, ask ONE short question with options (\"Each on its own place\", \"Mix them into one design\").",
  ].join(" ");
}

/** Only what the page can use goes back: known step kinds, real areas, styles, pieces, short texts, an ask last. */
// picture: one picture of the customer's is attached or still waiting (a sheet may be made LIKE it: reference)
export function cleanBrainAnswer(out, { areas = [], styles = [], sheets = [], photoCount = 0, photoStyles = [], picture = false } = {}) {
  const areaKey = (k) => (areas.some((a) => a.key === k) ? k : null);
  // (17 Nov 2026) picture numbers of the photos sent with the message: 1 … photoCount, no repeats
  const photoNos = (list) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= photoCount))];
  const style = (s) => (styles.includes(s) ? s : null);
  const totalConcepts = sheets.reduce((n, s) => n + (s.concepts || []).length, 0);
  const steps = [];
  for (const raw of Array.isArray(out?.steps) ? out.steps : []) {
    if (steps.length >= MAX_STEPS) break;
    const type = raw?.type;
    if (!STEP_TYPES.includes(type)) continue;
    if (type === "ask") {
      const question = clip(raw.question, 300);
      if (question.length < 2) continue;
      const options = (Array.isArray(raw.options) ? raw.options : []).map((o) => clip(o, 50)).filter((o) => o.length >= 1).slice(0, 4);
      steps.push({ type, question, options });
      break; // an ask is always last
    }
    if (type === "concepts") {
      const concepts = (Array.isArray(raw.concepts) ? raw.concepts : [])
        .map((c) => {
          // (21 Nov 2026) a second sleeve print only next to a first one: a lone "sleeve2" is the sleeve print
          const [s1, s2] = [c?.sleeve ? clip(c.sleeve, 200) : null, c?.sleeve2 ? clip(c.sleeve2, 200) : null];
          return {
            title: clip(c?.title, 50),
            front: c?.front ? clip(c.front, 300) : null,
            back: c?.back ? clip(c.back, 300) : null,
            sleeve: s1 || s2,
            sleeve2: s1 && s2 && s2 !== s1 ? s2 : null,
            colours: clip(c?.colours, 80),
            style: style(c?.style) || styles[0] || null,
          };
        })
        .filter((c) => c.title && (c.front || c.back || c.sleeve))
        .slice(0, CONCEPTS_PER_SHEET);
      if (concepts.length < 2) continue;
      // photos: the pictures of this message the sheet is built from (mixing several into one design, 17 Nov 2026)
      const used = photoNos(raw.photos);
      // reference (21 Nov 2026): made LIKE the customer's picture of a whole tee — that picture goes to the picture AI
      // as the reference (not as a logo printed as it is), so only with one picture and no other basis
      const reference = raw.reference === true && picture && !used.length;
      steps.push({
        type,
        brief: clip(raw.brief, 400) || concepts.map((c) => c.title).join(", "),
        concepts,
        logo: reference ? false : raw.logo === true || used.length > 0,
        ...(reference ? { reference: true, ...(raw.inspired === true ? { inspired: true } : {}) } : {}),
        ...(raw.basis === "tee" && !used.length && !reference ? { basis: "tee" } : {}),
        ...(used.length ? { photos: used } : {}),
      });
      continue;
    }
    if (type === "photos") {
      // each picture made its own way, on its own areas — only real pictures, jobs, areas and styles; the same picture
      // asked the same way twice is one item (it is made once)
      if (!photoCount || steps.some((s) => s.type === "photos")) continue;
      const items = [];
      for (const it of Array.isArray(raw.items) ? raw.items : []) {
        const [photo] = photoNos([it?.photo]);
        if (!photo) continue;
        const job = PHOTO_JOBS.includes(it.job) ? it.job : "photo";
        const keys = [...new Set((Array.isArray(it.areas) ? it.areas : [it.area]).map(areaKey).filter(Boolean))].slice(0, 3);
        const item = {
          photo,
          job,
          areas: keys,
          style: job === "art" ? (photoStyles.includes(it.style) ? it.style : null) : job === "inspired" ? style(it.style) : null,
          cutOut: job === "photo" ? it.cutOut !== false : true,
          change: job === "copy" ? clip(it.change, 200) || null : null,
          subject: job === "inspired" ? clip(it.subject, 300) || null : null,
          design: job === "copy" ? clip(it.design, 400) || null : null,
          words: job === "copy" && Array.isArray(it.words) ? it.words.map((w) => clip(w, 60)).filter(Boolean).slice(0, 8) : [],
          seen: clip(it.seen, 80),
        };
        const twin = items.find((x) => x.photo === item.photo && x.job === item.job && x.style === item.style && x.change === item.change && x.subject === item.subject && x.cutOut === item.cutOut);
        if (twin) twin.areas = [...new Set([...twin.areas, ...item.areas])].slice(0, 3);
        else items.push(item);
      }
      if (items.length) steps.push({ type, items: items.slice(0, MAX_PHOTOS * 2) });
      continue;
    }
    if (type === "match") {
      const brief = clip(raw.brief, 400);
      if (brief.length >= 2) steps.push({ type, piece: PIECES.includes(raw.piece) ? raw.piece : "back", brief });
      continue;
    }
    if (type === "team") {
      const players = (Array.isArray(raw.players) ? raw.players : [])
        .map((p) => ({ name: clip(p?.name, 24), number: p?.number == null ? null : String(p.number).replace(/[^0-9]/g, "").slice(0, 4) || null }))
        .filter((p) => p.name || p.number)
        .slice(0, 99);
      if (!players.length) continue;
      const on = (v, fallback) => (TEAM_ON.includes(v) ? v : fallback);
      steps.push({ type, players, namesOn: on(raw.namesOn, "back"), numbersOn: raw.numbersOn == null ? null : on(raw.numbersOn, "back") });
      continue;
    }
    if (type === "develop") {
      const picks = (Array.isArray(raw.picks) ? raw.picks : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && (totalConcepts ? n <= totalConcepts : n <= 12));
      if (!picks.length) continue;
      const pieces = Array.isArray(raw.pieces) ? raw.pieces.filter((p) => PIECES.includes(p)) : null;
      steps.push({ type, picks: [...new Set(picks)].slice(0, 4), sheet: Number.isInteger(Number(raw.sheet)) && Number(raw.sheet) >= 1 ? Number(raw.sheet) : null, pieces: pieces && pieces.length ? pieces : null, change: clip(raw.change, 300) || null });
      continue;
    }
    if (type === "draw") {
      const subject = clip(raw.subject, 700);
      if (subject.length < 2) continue;
      steps.push({ type, subject, area: areaKey(raw.area), style: style(raw.style) });
      continue;
    }
    if (type === "edit") {
      const message = clip(raw.message, 500);
      if (message.length >= 2) steps.push({ type, message });
      continue;
    }
    if (type === "slogans") {
      const about = clip(raw.about, 200);
      if (about.length >= 2) steps.push({ type, about, tone: TONES.includes(raw.tone) ? raw.tone : null });
      continue;
    }
    if (type === "menu") {
      if (MENU_ITEMS[raw.item]) steps.push({ type, item: raw.item });
      continue;
    }
    if (type === "size") {
      const h = Number(raw.heightCm);
      const w = Number(raw.weightKg);
      steps.push({ type, who: SIZE_WHO.includes(raw.who) ? raw.who : null, heightCm: h >= 90 && h <= 215 ? Math.round(h) : null, weightKg: w >= 10 && w <= 170 ? Math.round(w) : null });
      continue;
    }
    if (type === "reorder") {
      steps.push({ type, order: clip(raw.order, 30) || null, colour: clip(raw.colour, 40) || null });
      continue;
    }
    if (type === "orders" || type === "email" || type === "group") {
      if (!steps.some((s) => s.type === type)) steps.push({ type });
      continue;
    }
    if (type === "undo") steps.push({ type });
  }
  let chips = (Array.isArray(out?.chips) ? out.chips : []).map((c) => clip(c, 40)).filter((c) => c.length >= 1).slice(0, 4); // "1", "2" are chips too
  const ask = steps.find((s) => s.type === "ask");
  if (ask && ask.options.length) chips = ask.options;
  if (steps.some((s) => s.type === "concepts") && !chips.some((c) => /more/i.test(c))) chips = ["More options", ...chips].slice(0, 4);
  const reply = lines(out?.reply, REPLY_MAX);
  return { reply: reply || (steps.length ? "On it." : "How can I help with your tee?"), steps, chips };
}

// AI_CHAT_PROVIDER=mock: keyword answers that exercise every step kind (no Google call, nothing spent)
function mockBrain(said, { areas, styles, sheets }, facts = {}, history = [], { attached = null, logo = null, photos = 0 } = {}) {
  const low = said.toLowerCase();
  const front = areas.find((a) => /front/.test(a.key) && a.free !== false)?.key || areas[0]?.key || null;
  const back = areas.find((a) => /back/.test(a.key) && a.free !== false)?.key || null;
  const total = sheets.reduce((n, s) => n + (s.concepts || []).length, 0);
  const picks = parsePicks(low, Math.max(total, 1));
  if (photos > 1) {
    const mixed = mockPhotos(said, low, photos, { areas, styles, sheets, front, back });
    if (mixed) return mixed;
  }
  if (/\bundo\b|go back|revert/.test(low)) return { reply: "MOCK: undone.", steps: [{ type: "undo" }], chips: [] };
  // round 9 (13 Nov 2026): 💡 Suggest — words and chips only (each chip leads to a working stand-in answer: ask the
  // name / an edit / the tee colour)
  if (/give me (3|three) suggestions|suggestions? for my tee/.test(low)) return { reply: "MOCK: three ideas — your name on the back, a bigger front print, or the tee in Maroon.", steps: [], chips: ["Add my name on the back", "Make the front print bigger", "See it on Maroon"] };
  // round 8 (11 Nov 2026): email, group link, orders, order again, delivery dates, size from height and weight
  if (/e-?mail (me|it|my|this)|mail (me|it) |to my (e-?mail|mail)/.test(low)) return { reply: "MOCK: I'll email your design to you.", steps: [{ type: "email" }], chips: [] };
  if (/group link|friends? (to )?vote|let .* vote|collect (the )?(names|sizes)|\bpoll\b/.test(low)) return { reply: "MOCK: here is a link for your group.", steps: [{ type: "group" }], chips: [] };
  if (/(same|that|last|this) tee again|order (\S+ )?again|re-?order|\brepeat\b/.test(low)) {
    const no = said.match(/[A-Z]{2}-\d{4}-\d{3,}/i)?.[0] || null;
    const colour = (facts.teeColours || []).find((c) => low.includes(String(c).toLowerCase())) || null;
    return { reply: `MOCK: opening ${no || "your last tee"} again${colour ? ` in ${colour}` : ""}.`, steps: [{ type: "reorder", order: no, colour }], chips: [] };
  }
  if (/my orders?|where('?s| is) my (order|tee)|track|order status|cancel (my|the|that) order/.test(low)) {
    const last = (facts.orders || [])[0];
    return { reply: last ? `MOCK: your last order ${last.no} is ${last.status}.` : "MOCK: here are your orders.", steps: [{ type: "orders" }], chips: [] };
  }
  if (/deliver|arrive|reach me|how (many days|long)|when will (it|i)|need it by|get it by/.test(low)) {
    const d = facts.delivery;
    return { reply: d ? `MOCK: order today and it should reach you by about ${d.orderToday.arrivesBy} (an estimate).` : "MOCK: see the Shipping & Delivery page (/shipping-policy).", steps: [], chips: [] };
  }
  const cmM = low.match(/\b(\d{3})\s*cm\b/);
  const ftM = low.match(/\b(\d)\s*(?:ft|feet|foot)\s*(\d{1,2})?/) || low.match(/\b(\d)'\s*(\d{1,2})/);
  const kgM = low.match(/(\d{2,3})\s*kgs?\b/);
  if (cmM || ftM || kgM || /what size|which size|my size|size for (me|my)|size help/.test(low)) {
    const heightCm = cmM ? Number(cmM[1]) : ftM ? Math.round(Number(ftM[1]) * 30.48 + Number(ftM[2] || 0) * 2.54) : null;
    const who = /\b(kid|child|son|daughter|year old)\b/.test(low) ? "kids" : /\b(she|her|women|woman|girl|wife|mom|mother)\b/.test(low) ? "women" : /\b(he|him|men|man|boy|husband|dad|father)\b/.test(low) ? "men" : null;
    return { reply: "MOCK: let's find your size.", steps: [{ type: "size", who, heightCm, weightKg: kgM ? Number(kgM[1]) : null }], chips: [] };
  }
  // round 7: a list of people → one tee each; a budget line → worked out from the facts
  const listM = said.match(/(?:players?|names?|team)\s*[:\-]\s*(.+)$/i);
  if (listM && /,|\n/.test(listM[1])) {
    const players = listM[1].split(/[,\n]+/).map((s) => s.trim()).filter(Boolean).map((s) => { const m = s.match(/^(.*?)\s*(\d{1,4})?$/); return { name: m[1].trim(), number: m[2] || null }; });
    return { reply: `MOCK: ${players.length} tees, one each.`, steps: [{ type: "team", players, namesOn: "back", numbersOn: players.some((p) => p.number) ? "back" : null }], chips: ["Continue to review", "Add a sleeve logo"] };
  }
  const budgetM = low.match(/(\d{1,3})\s*tees?.*?(?:₹|rs\.?|budget)\s*([\d,]+)|(?:₹|rs\.?|budget)\s*([\d,]+).*?(\d{1,3})\s*tees?/);
  if (budgetM) {
    const n = Number(budgetM[1] || budgetM[4]); const each = Number(String(budgetM[2] || budgetM[3]).replace(/,/g, "")); const price = Number(facts.price) || 699;
    return { reply: `MOCK: ${n} tees at ₹${price} = ₹${n * price}${each < price ? ` — over ₹${each} each; words-only prints keep it at ₹${price - (Number(facts.pictureAddOn) || 0)}.` : " — fits."}`, steps: [], chips: ["Words-only design", "Show me designs"] };
  }
  // round 5: colourways of the picture on the tee, a matching piece from it, colours that suit it, "see it on X"
  if (/colourway|colorway|variations? of (this|it)|same in other styles/.test(low)) {
    const base = sheets.length * CONCEPTS_PER_SHEET;
    const concepts = ["gold and white inks", "red, blue and white inks", "white only, single ink"].map((c, i) => ({ title: `Mock colourway ${base + i + 1}`, front: `the same drawing as on the tee, in ${c}`, back: null, sleeve: null, colours: c, style: styles[0] || null }));
    return { reply: "MOCK: three colourways of your picture.", steps: [{ type: "concepts", brief: said, basis: "tee", concepts }], chips: ["More options"] };
  }
  const matchM = low.match(/\bmatching (back|sleeve|front)\b|\b(back|sleeve|front) (print )?to go with (this|it)/);
  if (matchM) {
    const piece = matchM[1] || matchM[2];
    return { reply: `MOCK: a matching ${piece} from your picture.`, steps: [{ type: "match", piece, brief: `a companion ${piece} piece in the same style${/name|words?|slogan/.test(low) ? `: ${said}` : ""}` }], chips: ["Make it bigger", "See it on other colours"] };
  }
  if (/which colou?rs? suit|see it on other colou?rs|other colou?rs/.test(low)) {
    const cols = (facts.teeColours || ["Maroon", "White", "Navy"]).filter((c) => c !== facts.teeColour).slice(0, 3);
    return { reply: `MOCK: ${cols.join(", ")} would suit these inks.`, steps: [], chips: cols.map((c) => `See it on ${c}`) };
  }
  const seeOn = low.match(/^(see|show) it on (\w+)/);
  if (seeOn) return { reply: `MOCK: here it is on ${seeOn[2]}.`, steps: [{ type: "edit", message: `Change the tee colour to ${seeOn[2]}` }], chips: ["Back to my colour", "Looks great!"] };
  // (21 Nov 2026) a picture of a whole tee + "like this" (or the answer "new inspired designs" while it waits): three
  // concepts made LIKE it — every print, both sleeves; a band round the sleeve becomes one on its outside
  // a picture with words that don't say what to do (the stand-in can't see it is a tee): the two tee buttons
  if (attached && /^(hmm+|ok|\?+|what can you do\??|use this)$/.test(low.trim()))
    return { reply: "MOCK: nice tee!", steps: [{ type: "ask", question: "Do you want a tee like this one, or new designs inspired by it?", options: TEE_PHOTO_CHOICES }], chips: [] };
  // ("inspired" = new designs with its feel, not a copy)
  const inspired = /inspired|ideas from|in (this|that) style|not a copy/.test(low);
  if (attached && (inspired || /\blike (this|that|it)\b|similar|same as (this|that)|make me this|copy this/.test(low))) {
    const base = sheets.length * CONCEPTS_PER_SHEET;
    const twist = inspired ? ["a new mascot with the same brush strokes", "new bold lettering in the same style", "a new badge in the same colour mood"] : ["as in the picture", "in red and black inks", "with my own name in place of the brand words"];
    const concepts = twist.map((t, i) => ({
      title: `Mock ${inspired ? "inspired" : "like-this"} ${base + i + 1}`,
      front: `small logo on the left chest, brush strokes down the left side of the front, ${t}`,
      back: `the brand name in tall letters down the centre of the back, ${t}`,
      sleeve: "a short line of words on the left sleeve",
      sleeve2: "a band with the brand name on the outside of the right sleeve",
      colours: i === 1 ? "red, black" : "black, yellow",
      style: styles[0] || null,
    }));
    return { reply: `MOCK: three ${inspired ? "new designs inspired by" : "tees like"} your picture. The sleeve band goes on the outside of the sleeve — a print can't go all the way round.`, steps: [{ type: "concepts", brief: said, reference: true, ...(inspired ? { inspired: true } : {}), concepts }], chips: ["More options"] };
  }
  // a picture attached (or a logo on file) + "use our logo": three concepts built around it
  if ((attached || logo) && /logo|brand|this picture|this image|use (this|it|our)/.test(low)) {
    const base = sheets.length * CONCEPTS_PER_SHEET;
    const concepts = ["logo big on the chest", "logo small on the left chest, the cafe name on the back", "logo inside a round badge"].map((f, i) => ({ title: `Mock logo concept ${base + i + 1}`, front: f, back: i === 1 ? "the cafe name large" : null, sleeve: null, colours: "as the logo", style: styles[0] || null }));
    return { reply: "MOCK: three concepts with your logo.", steps: [{ type: "concepts", brief: said, logo: true, concepts }], chips: ["More options"] };
  }
  if (attached && /cartoon|sketch|art|redraw/.test(low)) return { reply: "MOCK: let's turn your photo into art.", steps: [{ type: "menu", item: "Photo to art" }], chips: [] };
  // built-in helpers by their words (the real brain reads meaning; the stand-in only keywords)
  const menus = [["photo to art|my photo|from a photo", "Photo to art"], ["upload|my own logo|my logo", "Upload a picture"], ["my pictures|pictures i made|from before", "My pictures"], ["continue to review|go to review|order now|checkout", "Continue to review"], ["good enough to print|check my design|blurry", "Check my design"], ["team order|player list|for my team of", "Team order"], ["template|ready layout", "Start from a template"], ["which colours|colour help|ink colour", "Colour help"], ["do it for me|can't do this|cant do this|talk to a human|ask the team|someone help", "Ask the team"]];
  for (const [re, item] of menus) if (new RegExp(re).test(low)) return { reply: `MOCK: opening ${item}.`, steps: [{ type: "menu", item }], chips: [] };
  // "the front of 1 and the back of 3": one develop step per concept, each with its piece
  const mix = total && low.match(/\b(front|back|sleeve) of (\d{1,2})\b.*\b(front|back|sleeve) of (\d{1,2})\b/);
  if (mix) return { reply: `MOCK: the ${mix[1]} of ${mix[2]} with the ${mix[3]} of ${mix[4]}.`, steps: [{ type: "develop", picks: [Number(mix[2])], sheet: null, pieces: [mix[1]], change: null }, { type: "develop", picks: [Number(mix[4])], sheet: null, pieces: [mix[3]], change: null }], chips: ["Make it bigger", "More options"] };
  if (total && picks.length && (isBarePick(low, total) || /like|suit|pick|choose|go with|develop|want|only the|but /.test(low)))
    return { reply: `MOCK: making concept ${picks.join(" and ")} for you.`, steps: [{ type: "develop", picks, sheet: null, pieces: /only the front|front only/.test(low) ? ["front"] : /only the back|back only/.test(low) ? ["back"] : null, change: /\bbut\b|\bwith\b|\bin (gold|blue|red|white)/.test(low) ? said.replace(/^.*?\b(but|with)\b\s*/, "").replace(/^with\s+/, "").trim() || null : null }], chips: ["Make it bigger", "Different style", "More options"] };
  if (/name is|called/.test(low) || /\badd (number|the number|no\.?) ?\d/.test(low) || /\b(tee|t-?shirt) to (black|white|maroon|red|navy|olive|yellow)/.test(low))
    return { reply: "MOCK: done.", steps: [{ type: "edit", message: said }], chips: ["Undo", "Make it bigger"] };
  if (/my name|put (the )?name|with (the )?name/.test(low) && !/name is|called/.test(low) && !/[A-Z]{2,}/.test(said))
    return { reply: "MOCK: what name should I print?", steps: [{ type: "ask", question: "What name should I print?", options: ["Vinith", "Skip"] }], chips: [] };
  if (/\bmore\b|another three|different style|more minimal|don't like any|too busy|too plain|other colours/.test(low) || /concept|design|ideas?|tee for|t-?shirt for|make me a|create|complete|something for|birthday|wedding|fest|avengers/.test(low)) {
    const brief = said;
    const base = sheets.length * CONCEPTS_PER_SHEET;
    const concepts = Array.from({ length: CONCEPTS_PER_SHEET }, (_, i) => ({
      title: `Mock concept ${base + i + 1}`,
      front: `${["a bold emblem", "a comic-panel scene", "a minimal line icon"][i]} for: ${brief.slice(0, 60)}`,
      back: i === 2 ? null : `large lettering across the back (${["ASSEMBLE", "VORTEX", "TEAM"][i]})`,
      sleeve: i === 0 ? "a small matching emblem" : null,
      colours: ["gold and white", "red, blue and white", "white only"][i],
      style: styles[i % Math.max(1, styles.length)] || null,
    }));
    return { reply: `MOCK: here are three concepts for your ${facts.teeColour || ""} tee.`, steps: [{ type: "concepts", brief, concepts }], chips: ["More options", "1", "2", "3"] };
  }
  if (/\b(draw|picture|logo|mascot|illustration|lettering|look like a)\b/.test(low) && !/just draw|quickly|one picture|another one|draw it now|lettering/.test(low)) {
    const area = /\bback\b/.test(low) ? "back" : "front";
    const what = said.replace(/^(please )?(draw|make|put)( me)?( an?| the)?\s+/i, "").replace(/\s+(on|for) the (front|back|sleeve).*$/i, "");
    const base = sheets.length * CONCEPTS_PER_SHEET;
    const takes = ["a fierce realistic", "a bold mascot", "a minimal line"];
    const concepts = takes.map((take, i) => ({ title: `Mock ${take.split(" ").pop()} ${base + i + 1}`, [area]: `${take} ${what}`, [area === "front" ? "back" : "front"]: null, sleeve: null, colours: ["natural colours", "gold and black", "white only"][i], style: styles[i % Math.max(1, styles.length)] || null }));
    return { reply: `MOCK: three takes on ${what} for the ${area} — pick one.`, steps: [{ type: "concepts", brief: said, concepts }], chips: ["More options", "Just draw one"] };
  }
  if (/\b(draw|picture|logo|mascot|illustration|lettering|look like a)\b/.test(low)) {
    const area = /\bback\b/.test(low) && back ? back : front;
    return { reply: "MOCK: drawing it now.", steps: [{ type: "draw", subject: said.replace(/^(please )?(draw|make)( me)?( an?| the)?\s+/i, ""), area, style: styles[0] || null }], chips: ["Show me 3 options", "Different style", "Put it on the back"] };
  }
  if (/\b(bigger|smaller|colou?r|move|gold|red|curve|delete|font|remove)\b/.test(low)) return { reply: "MOCK: done.", steps: [{ type: "edit", message: said }], chips: ["Undo", "Make it bigger"] };
  if (/slogan|quote|caption/.test(low)) return { reply: "MOCK: here you go.", steps: [{ type: "slogans", about: said, tone: null }], chips: [] };
  if (/\bsize\b/.test(low)) return { reply: "MOCK: let's find your size.", steps: [{ type: "size", who: null, heightCm: null, weightKg: null }], chips: [] };
  if (/price|cost|how much/.test(low)) return { reply: `MOCK: this tee is ₹${facts.price || "…"}.`, steps: [], chips: ["Show me designs"] };
  if (/deliver|return|refund/.test(low)) return { reply: "MOCK: see the Shipping & Delivery page (/shipping-policy).", steps: [], chips: [] };
  // (8 Dec 2026, website-only chat) something not about IDENTEE: one kind line back to the tee, no steps
  if (/\b(cricket|world cup|movie|film|weather|homework|photosynthesis|maths?|capital of|news|recipe|bitcoin)\b/.test(low)) {
    return { reply: "MOCK: I'm here for IDENTEE and your tee — I can't help with that one.", steps: [], chips: ["Show me designs"] };
  }
  // a question about IDENTEE or a writing task for a tee: a full answer in words, laid out like the real brain's
  // (paragraphs, a list, bold), no steps — and a tee chip only for a wish or a quote
  if (/\?\s*$|^(what|why|how|who|when|where|which|tell me|explain|write|can you|could you|is it|are you|translate|hi|hello|hey|thanks|thank you)\b/.test(low)) {
    const wish = /\b(wish|poem|quote|caption|message)\b/.test(low);
    return {
      reply: `MOCK: a full answer to "${said.slice(0, 80)}".\n\nHere is the **main point** in a short paragraph.\n\n- first thing to know\n- second thing to know\n\n1. a step\n2. another step`,
      steps: [],
      chips: wish ? ["Put this on a tee", "Make it shorter"] : ["Tell me more"],
    };
  }
  return { reply: "MOCK: tell me what you'd like on your tee — a design idea, a picture, words, or an occasion.", steps: [], chips: ["Designs for my college fest", "Draw a lion", "A slogan for my team"] };
}

// AI_CHAT_PROVIDER=mock, several pictures (17 Nov 2026): mix them (a concept sheet from all of them), each on its own
// place (a "photos" step: by the areas and art words said), or ask which — never a picture made without being asked
function mockPhotos(said, low, n, { areas, styles, sheets, front, back }) {
  const all = Array.from({ length: n }, (_, i) => i + 1);
  if (/\b(mix|combine|merge|blend|collage|together|one design|style of|in the style|same style)\b/.test(low)) {
    const base = sheets.length * CONCEPTS_PER_SHEET;
    const concepts = ["all the pictures in one bold badge", "picture 2 drawn in the style of picture 1", "a collage of every picture"].map((f, i) => ({ title: `Mock mix ${base + i + 1}`, front: f, back: null, sleeve: null, colours: "as the pictures", style: styles[0] || null }));
    return { reply: `MOCK: three designs that mix your ${n} pictures.`, steps: [{ type: "concepts", brief: said, logo: true, photos: all, concepts }], chips: ["More options"] };
  }
  const chest = areas.find((a) => /chest/.test(a.key) && a.free !== false)?.key || null;
  const sleeve = areas.find((a) => /sleeve/.test(a.key) && a.free !== false)?.key || null;
  // the places said, in the order said ("logo on the chest and the photo on the back")
  const said2 = [...low.matchAll(/\b(chest|back|front|sleeve)\b/g)].map((m) => ({ chest, back, front, sleeve })[m[1]]).filter(Boolean);
  const art = /\bcartoons?\b/.test(low) ? "Cartoon" : /\bsketch(es)?\b/.test(low) ? "Sketch" : null;
  const job = /\bcopy|same design\b/.test(low) ? "copy" : art ? "art" : "photo";
  if (said2.length || art || /\b(each|own place|separately|all of them|both|remove (the )?backgrounds?)\b/.test(low)) {
    const free = [front, back, chest, sleeve].filter(Boolean);
    const items = all.map((p, i) => ({ photo: p, job: /logo/.test(low) && i === 0 ? "photo" : job, areas: [said2[i] || free.find((k) => !said2.includes(k) && !free.slice(0, i).includes(k)) || free[i % free.length]].filter(Boolean), style: art, cutOut: true, seen: `mock picture ${p}` }));
    return { reply: `MOCK: here's a plan for your ${n} pictures — check it, then tap Make all.`, steps: [{ type: "photos", items }], chips: [] };
  }
  return { reply: `MOCK: what should I do with your ${n} pictures?`, steps: [{ type: "ask", question: `What should I do with your ${n} pictures?`, options: ["Each on its own place", "Mix them into one design", "Make them cartoons"] }], chips: [] };
}
