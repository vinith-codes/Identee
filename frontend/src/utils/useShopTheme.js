// utils/useShopTheme.js — a Shop your IDENTEE collection's theme, for the shop's pages (1 Dec 2026)
//
// useShopTheme("ayyappa") → the theme to draw (null = the plain look). Published themes come from
// GET /api/shop/themes (read once per minute). A PREVIEW shows the admin's draft instead:
//   • the admin's Theme Studio shows the shop in a frame named "identee-preview:<token>" (or "identee-preview:plain"
//     for the plain side of before / after) and sends every change with postMessage, so the frame updates as they type;
//   • the private preview link (…?themePreview=<token>) shows the draft on a phone; it is remembered for the visit.
import { useEffect, useState } from "react";
import axios from "axios";
import { adminHref } from "./siteUrls";
import { loadFont } from "./themeLook";

const BACKEND_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const MSG = "identee-theme-preview";

// --- the preview, if this page is one ---
function previewToken() {
  if (typeof window === "undefined") return "";
  const fromFrame = /^identee-preview:([a-f0-9]{16,}|plain)$/.exec(window.name || "")?.[1];
  if (fromFrame) return fromFrame;
  try {
    const fromLink = new URLSearchParams(window.location.search).get("themePreview");
    if (fromLink && /^[a-f0-9]{16,}$/.test(fromLink)) {
      sessionStorage.setItem("identee.themePreview", fromLink);
      return fromLink;
    }
    return sessionStorage.getItem("identee.themePreview") || "";
  } catch {
    return "";
  }
}
export const PREVIEW = previewToken(); // "" | "plain" | a token
export const inThemeFrame = typeof window !== "undefined" && window.parent !== window && /^identee-preview:/.test(window.name || "");

// --- shared state: every hook on the page sees the same themes ---
let published = null; // { key: theme }
let publishedAt = 0;
let loading = null;
let preview = null; // { key, theme } — the draft being previewed
const listeners = new Set();
const tell = () => listeners.forEach((fn) => fn());

function loadPublished() {
  if (PREVIEW === "plain") return Promise.resolve();
  if (published && Date.now() - publishedAt < 60_000) return Promise.resolve();
  if (!loading) {
    loading = axios
      .get(`${BACKEND_URL}/api/shop/themes`)
      .then((r) => {
        published = r.data?.themes || {};
        publishedAt = Date.now();
      })
      .catch(() => {
        published = published || {};
      })
      .finally(() => {
        loading = null;
        tell();
      });
  }
  return loading;
}

let previewAsked = false;
function loadPreview() {
  if (previewAsked || !PREVIEW || PREVIEW === "plain") return;
  previewAsked = true;
  axios
    .get(`${BACKEND_URL}/api/shop/themes/preview/${PREVIEW}`)
    .then((r) => {
      if (!preview && r.data?.key) preview = { key: r.data.key, theme: r.data.theme };
      tell();
    })
    .catch(() => {});
}

// the admin's screen sends each change straight away (only from the admin's own website)
if (typeof window !== "undefined" && inThemeFrame) {
  // the admin's address: another website on the live shop, this one on the laptop (adminHref decides the same way)
  const parentOrigin = new URL(adminHref("/"), window.location.origin).origin;
  const okOrigin = (e) => e.origin === window.location.origin || e.origin === parentOrigin;
  window.addEventListener("message", (e) => {
    if (!okOrigin(e) || e.data?.type !== MSG || !e.data.key || !e.data.theme) return;
    preview = { key: String(e.data.key), theme: e.data.theme };
    tell();
  });
  // before / after: the two frames scroll together (each tells the admin's screen where it is; the other follows)
  let following = false;
  let frame = 0;
  window.addEventListener("message", (e) => {
    if (!okOrigin(e) || e.data?.type !== "identee-preview-scrollto") return;
    following = true;
    window.scrollTo(0, Number(e.data.y) || 0);
    setTimeout(() => (following = false), 80);
  });
  window.addEventListener(
    "scroll",
    () => {
      if (following || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        window.parent.postMessage({ type: "identee-preview-scrolled", name: window.name, y: window.scrollY }, parentOrigin);
      });
    },
    { passive: true },
  );
  // (this code loads with the shop's page, after the frame itself: say so, and the admin's screen sends the theme now)
  window.parent.postMessage({ type: "identee-preview-ready", name: window.name }, parentOrigin);
}

export function themeFor(key) {
  if (!key || PREVIEW === "plain") return null;
  if (preview && preview.key === key) return preview.theme;
  return published?.[key] || null;
}

export default function useShopTheme(key) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    listeners.add(fn);
    loadPublished();
    loadPreview();
    return () => listeners.delete(fn);
  }, []);
  const theme = themeFor(key);
  useEffect(() => {
    if (theme?.font) loadFont(theme.font);
  }, [theme?.font]);
  return theme;
}

// every collection's theme (the Shop home's cards)
export function useShopThemes() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    listeners.add(fn);
    loadPublished();
    loadPreview();
    return () => listeners.delete(fn);
  }, []);
  return themeFor;
}
