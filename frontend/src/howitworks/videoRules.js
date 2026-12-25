// howitworks/videoRules.js — which "How it works" video opens by itself, and when (25 Dec 2026, the owner: a new customer who
// opens Create your IDENTEE doesn't know how to use it: "make it play by itself, with a cross to close it").
// It opens EVERY time a new tee is started with a button (the owner, later that day: "it should show every time when the
// button is clicked; if they don't need it they can close it with the cross"). A refresh, Back / Forward or a link typed in
// is no button: there it opens only if this browser has never shown any of them.
// Three films (25 Dec 2026, the owner: "from shop your identee if they click customize we want to show a trail video of
// customizing the existing tee" and "same for team order also"):
//   start  a new tee · shop  a tee from Shop your IDENTEE, after "Customize this tee" · team  a team / group order
export const SEEN_KEYS = { start: "identee:howItWorks:v1", shop: "identee:howItWorks:shop:v1", team: "identee:howItWorks:team:v1" };

// the same steps as each video's captions: read out by screen readers, and shown when the video can't load
export const STEPS = {
  start: [
    "Pick a colour and size.",
    "Choose where to print: tap “Where to print”, or tap the tee itself.",
    "Add your words.",
    "Add a picture: your own photo or a free design.",
    "Move it and make it bigger until it looks right.",
    "Or ask the Assistant: log in, type your idea, and it draws it for you.",
    "Check every side of your tee.",
    "Add to cart. We print it and deliver it to you.",
  ],
  shop: [
    "This tee is yours to change. The one in the shop stays as it is.",
    "Tap the picture to move it or make it smaller, or use your own photo.",
    "Add your name.",
    "Or ask the Assistant: log in, type what you want, and it changes the tee for you.",
    "Pick another colour or size.",
    "Check every side of your tee.",
    "Add to cart. We print it and deliver it to you.",
  ],
  team: [
    "Pick your team’s colour.",
    "Tap the words on the tee and type your team name.",
    "Or ask the Assistant: log in, type your idea, and it draws your team’s picture.",
    "Add your players: paste your list of names, numbers and sizes.",
    "See each player’s own tee.",
    "Add to cart. One order, one tee for each player.",
  ],
};

export function wasSeen(film = "start", store = globalThis.localStorage) {
  try {
    return Boolean(store.getItem(SEEN_KEYS[film]));
  } catch {
    return true; // (a browser that keeps nothing would show it on every visit: leave it to the button)
  }
}

export function markSeen(film = "start", store = globalThis.localStorage) {
  try {
    store.setItem(SEEN_KEYS[film], String(Date.now()));
  } catch {
    /* nothing to keep it in */
  }
}

// Which film opens by itself when the room is entered (null = none).
// clicked: a button or link on the site brought them here (not a refresh or Back) · fresh: a new tee is being started ·
// saved: one of their saved designs or chats is being opened (cart "Edit design", My designs) · step: the room's step ·
// earlier: an unfinished design is waiting · fromShop: they tapped "Customize this tee" · team: a team / group order ·
// busyWith: they came with something else in hand (a trend, a Wall picture, an idea they typed), so a video would be in
// the way · seen: (film) => boolean
export function filmToOpen({ seen = wasSeen, clicked = false, fresh = false, saved = false, step, earlier, fromShop = false, team = false, busyWith = false }) {
  if (busyWith) return null;
  const never = !Object.keys(SEEN_KEYS).some((f) => seen(f));
  if (fromShop) return clicked || never ? "shop" : null; // (this tee opens straight on the designing step)
  const film = team ? "team" : "start";
  if (clicked && fresh) return film;
  if (saved || step !== "fit" || earlier) return null;
  return never ? film : null;
}

// plays by itself unless the phone asks for less movement or less data (then it waits for a tap on ▶)
export function playsByItself(win = globalThis.window) {
  if (win?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return false;
  return !win?.navigator?.connection?.saveData;
}
