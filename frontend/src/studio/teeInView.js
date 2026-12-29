// studio/teeInView.js — phones: the whole tee in the part of the 3D view a half-height panel leaves free (30 Dec 2026).
// The owner: "the T-shirt is not fully visible in the Design with Assistant section ... make the t-shirt small and show".
//
// The camera itself isn't moved (turning, zooming, the views and the area close-ups stay as they are): the finished
// picture is made smaller and slid up, by the camera's view offset. Taps on the tee follow it by themselves.

const TOP = 14; // free pixels over the collar
const BOTTOM = 12; // and between the hem and the panel
const LEAST = 110; // less room than this (the keyboard is up, the panel is nearly full height): left as it is

/**
 * @param width, height  the 3D view, in pixels
 * @param free           pixels of it above the panel (null = nothing covers it)
 * @param top, bottom    where the tee's collar and hem are in the uncovered view, in pixels
 * @returns {{ scale, x, y } | null}  the picture's scale, and the offset of the window onto it; null = as it is
 */
export function teeInView({ width, height, free, top, bottom }) {
  if (free == null || free >= height - 1) return null;
  const tall = bottom - top;
  if (!(tall > 0) || !(width > 0)) return null;
  const room = free - TOP - BOTTOM;
  if (room < LEAST - TOP - BOTTOM) return null;
  const scale = Math.min(1, room / tall);
  const middle = TOP + room / 2; // where the tee's middle goes
  return { scale, x: width / 2 - width / (2 * scale), y: (top + bottom) / 2 - middle / scale };
}
