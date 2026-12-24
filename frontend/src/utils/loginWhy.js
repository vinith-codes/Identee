// utils/loginWhy.js (24 Dec 2026)
//
// The login page used to open with no word on why ("Add to cart" → a black page saying "Welcome"). A page that sends a
// customer there now says what for: navigate("/login", { state: { from, why, of, safe } })
//   why   the key below   ·   of    "design" (the design room) or "tee" (a finished tee)
//   safe  true only when the page checked that the design is kept on this device
import { safeNextPath } from "./fc2aPageHelpers";

const WHY = {
  cart: { design: "Log in to add your tee to the cart.", tee: "Log in to add this tee to your cart." },
  buy: { design: "Log in to order your tee.", tee: "Log in to order this tee." },
  save: "Log in to save this design in My designs.",
  upload: "Log in to upload your photo or logo.",
  pictures: "Log in to see your own pictures.",
  assistant: "Log in to design with the Assistant.",
  photo: "Log in to make a photo of your tee.",
  email: "Log in, and we email this design to you.",
  design: "Log in to carry on with your design.",
  change: "Log in to make this tee your own.",
  photoOn: "Log in to put your photo on this tee.",
  favourite: "Log in to keep this tee in your favourites.",
  wall: "Log in to do this on the IDENTEE Wall.",
};
// @returns { reason, then, back: { to, label } } — reason "" when nobody said why
export function loginWhy(state) {
  const s = state && typeof state === "object" ? state : {};
  const said = Object.hasOwn(WHY, s.why) ? WHY[s.why] : "";
  const design = s.of === "design";
  const reason = typeof said === "string" ? said : said[design ? "design" : "tee"];
  const to = safeNextPath(s.from);
  const back = reason && to ? { to, label: design ? "Back to my design" : s.of === "tee" ? "Back to the tee" : "Back" } : { to: "/", label: "Back to the shop" };
  const then = !reason ? "" : design ? (s.safe ? "Your design is safe. We bring you back to it." : "We bring you back to the design room.") : "We bring you straight back.";
  return { reason, then, back };
}
