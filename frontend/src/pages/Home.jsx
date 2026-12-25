// pages/Home.jsx — the storefront home page.
//
// Only what a visitor needs (25 Dec 2026, the owner: "remove the unnecessary things from the home screen, keep only the
// most needed ones"), each thing said once: the hero with its two ways in, the collections of Shop your IDENTEE, every
// way to make a tee, team orders, and how it works. The footer is components/SiteFooter.jsx (every page).
import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchGarmentTypes } from "../redux/slices/garmentTypeSlice";
import { fetchAllGarmentImages } from "../redux/slices/garmentImageSlice";
import { fetchPublicSettings } from "../redux/slices/publicSettingsSlice";
import { isSellable } from "../utils/garments";
import shopService from "../services/shopService";
import { pickSceneTees } from "../utils/homeScene";

// the collections that get a row on the home page next to SCENE's (24 Nov 2026)
// the collections on the "Pick your story" stage: the admin picks them (Manage the shop, 24 Nov 2026); these until then
const HOME_ROWS = ["gta", "ayyappa"];
import {
  HomeHero,
  HomeTeam,
  HomeSteps,
  HomeScene,
  HomeCollections,
  HomeCreate,
} from "../components/home/HomeSections";
import useReveal from "../components/home/useReveal";
import "../components/home/home.css";



// Hero colours, in this order when the garment has them.
const HERO_ORDER = ["black", "white", "maroon", "navy", "bottle-green", "lavender", "beige", "royal-blue"];

function WhatsAppIcon({ size = 18, color = "#25D366" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <path d="M17.5 14.4c-.3-.1-1.7-.8-1.9-.9-.3-.1-.5-.1-.6.1-.2.3-.7.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.4-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6.1-.1.3-.3.4-.5.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5C10.3 9 9.8 7.8 9.6 7.3c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 5 4.3.7.3 1.2.5 1.7.6.7.2 1.3.2 1.8.1.5-.1 1.7-.7 2-1.4.2-.7.2-1.2.1-1.4-.1-.1-.3-.2-.6-.3Z" />
      <path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Zm0 18.2c-1.6 0-3.2-.4-4.5-1.3l-.3-.2-3.1.8.8-3-.2-.3A8.2 8.2 0 1 1 12 20.2Z" />
    </svg>
  );
}

function InstagramIcon({ size = 18, color = "#fff" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.6"
    >
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="1" fill={color} stroke="none" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  FLOATING SOCIAL — WhatsApp + Instagram, fixed bottom right          */
/* ------------------------------------------------------------------ */
function FloatingSocial({ settings = {} }) {
  // phones: the bubble comes once the page is scrolled — on the first screen it covered "Shop your IDENTEE" (25 Dec 2026)
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const look = () => setScrolled(window.scrollY > 260);
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, []);
  // Admin → Settings → General (WhatsApp number, else the phone number); nothing until it loads
  const whatsappDigits = String(settings["general.whatsappNumber"] || settings["general.phoneNumber"] || "").replace(/\D/g, "");
  if (!whatsappDigits) return null;
  const waDigits = whatsappDigits.length === 10 ? `91${whatsappDigits}` : whatsappDigits;

  const instagramRaw = settings["general.instagramUrl"];
  const instagramHref = instagramRaw
    ? instagramRaw.startsWith("http")
      ? instagramRaw
      : `https://instagram.com/${instagramRaw.replace(/^@/, "")}`
    : "https://instagram.com";

  return (
    <div className={`identee-floating-social${scrolled ? "" : " top"}`}>
      <a
        href={`https://wa.me/${waDigits}`}
        target="_blank"
        rel="noreferrer"
        className="identee-floating-btn identee-floating-whatsapp"
        aria-label="Chat on WhatsApp"
      >
        <WhatsAppIcon color="#fff" size={22} />
      </a>
      <a
        href={instagramHref}
        target="_blank"
        rel="noreferrer"
        className="identee-floating-btn identee-floating-instagram"
        aria-label="Follow on Instagram"
      >
        <InstagramIcon size={20} />
      </a>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  MAIN COMPONENT                                                     */
/* ------------------------------------------------------------------ */
export default function Home() {
  const dispatch = useDispatch();
  const { items: garmentTypes } = useSelector((s) => s.garmentType);
  const { items: garmentImages } = useSelector((s) => s.garmentImage);
  const { values: publicSettings, isLoaded: settingsLoaded } = useSelector((s) => s.publicSettings);
  // "Shop your IDENTEE" open (Admin → Settings → General), else Coming soon: no featured products, the card says so
  const shopOpen = publicSettings?.["general.shopOpen"] === true;
  const [scene, setScene] = useState([]); // SCENE Movie Products: featured first, topped up with the newest
  const [rows, setRows] = useState({}); // the GTA and Ayyappa tees: { gta: [...], ayyappa: [...] }
  const [collections, setCollections] = useState([]); // Shop your IDENTEE's collections (SCENE Movie Products…)
  const root = useRef(null);

  // (14 Dec 2026) the settings fetch has its own effect — in one effect with `settingsLoaded`, the garments and garment
  // pictures were asked for a second time on every visit, as soon as the settings arrived
  useEffect(() => {
    dispatch(fetchGarmentTypes()); // live customizable garments only
    dispatch(fetchAllGarmentImages());
  }, [dispatch]);
  useEffect(() => {
    if (!settingsLoaded) dispatch(fetchPublicSettings());
  }, [dispatch, settingsLoaded]);

  // the SCENE tees: featured ones first, then the newest (the client, 30 Oct 2026: the newly added tees on the home page)
  useEffect(() => {
    let alive = true;
    Promise.all([
      shopService.listProducts({ collection: "scene", featured: 1, limit: 12 }).catch(() => ({ items: [] })),
      shopService.listProducts({ collection: "scene", limit: 48 }).catch(() => ({ items: [] })),
      shopService.listProducts({ limit: 1 }).catch(() => ({ items: [] })),
    ]).then(async ([f, n, all]) => {
      if (!alive) return;
      // the stage's collections: the ones the admin ticked for the home page (in the shop's order)
      const keys = all.facets?.collections ? all.facets.collections.filter((c) => c.home && c.key !== "none").map((c) => c.key) : HOME_ROWS;
      const more = await Promise.all(keys.map((key) => shopService.listProducts({ collection: key, limit: 48 }).catch(() => ({ items: [] }))));
      if (!alive) return;
      setCollections(all.facets?.collections || []);
      // only tees that have a photo: online, or on our own server (/uploads/..., since the move from Cloudinary on 6 Nov 2026)
      const withPhoto = (list) => list.filter((p, i, a) => /^(https?:\/\/|\/uploads\/)/.test(p.images?.[0] || "") && a.findIndex((x) => x.key === p.key) === i);
      setScene(pickSceneTees(withPhoto([...f.items, ...n.items]))); // the newest designs first, White and dark in turn, at most two green (utils/homeScene.js)
      // (24 Nov 2026, the owner: "in the home page the gta and ayyappa tees should be visible what we made for scene")
      // a row each like SCENE's, black tees only, picture tees first (the shop's own order); the plain "Make your own"
      // GTA tee stays in the shop
      setRows(Object.fromEntries(keys.map((key, i) => [key, pickSceneTees(withPhoto(more[i].items).filter((p) => !/·\s*make your own\s*$/i.test(p.brandname || "")), 10, { dark: true })])));
    });
    return () => {
      alive = false;
    };
  }, []);

  // the customizable garment (the Oversized Tee) and its colour photos
  const sellable = garmentTypes.filter((g) => isSellable(g, garmentImages));
  const garment = sellable[0] || null;
  const colours = (() => {
    if (!garment) return [];
    const list = (garment.colors || [])
      .map((c) => {
        const doc = garmentImages.find((p) => p.garmentType === garment.key && p.colorSlug === c.slug);
        return doc?.front?.imageUrl ? { slug: c.slug, name: c.name, hex: c.hex, front: doc.front.imageUrl, back: doc.back?.imageUrl || "" } : null;
      })
      .filter(Boolean);
    const rank = (c) => (HERO_ORDER.indexOf(c.slug) === -1 ? 99 : HERO_ORDER.indexOf(c.slug));
    return list.sort((a, b) => rank(a) - rank(b));
  })();
  const centre = garment?.printAreas?.find((a) => a.key === "centre-front");
  const printCm = centre?.width && centre?.height ? [centre.width, centre.height] : [28, 32];

  useReveal(root, [scene.length, colours.length, rows]);
  const sceneTotal = collections.find((c) => c.key === "scene")?.count || 0;
  // the GTA and Ayyappa rows, in the shop's order of collections (the newest first)
  const homeRows = Object.keys(rows).map((key) => ({ key, products: rows[key] || [], total: collections.find((c) => c.key === key)?.count || 0, at: collections.findIndex((c) => c.key === key) })).sort((a, b) => (a.at < 0 ? 99 : a.at) - (b.at < 0 ? 99 : b.at));

  // two finished tees beside the big one on the first screen: the second tee of each of the first two collections (the
  // first is the big one of its stage, just below)
  const picks = shopOpen ? homeRows.filter((r) => r.products.length >= 3).slice(0, 2).map((r) => r.products[1]) : [];
  const from = Math.min(...sellable.map((g) => g.basePrice).filter((p) => p > 0));

  return (
    <div className="hm" ref={root}>
      <style>{`
        /* ---- footer link grid ---- */
        .identee-footer-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 32px;
        }

        /* ---- floating social icons (fixed, bottom right: on the left they covered the start of the text and buttons) ---- */
        .identee-floating-social {
          position: fixed;
          right: 20px;
          bottom: 24px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          z-index: 60;
        }
        .identee-floating-btn {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 10px 22px -8px rgba(21,19,15,0.35);
          transition: transform 0.2s ease;
        }
        .identee-floating-btn:hover { transform: scale(1.08); }
        .identee-floating-whatsapp { background: #25D366; }
        .identee-floating-instagram {
          background: radial-gradient(circle at 30% 110%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%);
        }

        @media (max-width: 900px) {
          .identee-footer-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 760px) {
          /* above the phones' bottom bar (MobileTabBar) */
          .identee-floating-social { right: 10px; bottom: calc(76px + env(safe-area-inset-bottom, 0px)); gap: 10px; }
          .identee-floating-btn { width: 44px; height: 44px; }
          .identee-floating-social { transition: opacity .25s, visibility .25s; }
          .identee-floating-social.top { opacity: 0; visibility: hidden; }
          /* one bubble only, so less of the page is covered (Instagram is in the footer) */
          .identee-floating-instagram { display: none; }
        }
      `}</style>
      <FloatingSocial settings={publicSettings} />

      <HomeHero garment={garment} colours={colours.slice(0, 6)} printCm={printCm} shopOpen={shopOpen} from={Number.isFinite(from) ? from : 0} picks={picks} />
      {/* ("Trending now" — the GTA card — left the home page on 23 Nov 2026: the owner moved GTA into Shop your IDENTEE
          as a collection of its own; HomeTrends stays in HomeSections.jsx, not shown) */}
      {shopOpen && <HomeScene products={scene} total={sceneTotal} />}
      {/* GTA, Ayyappa … together: one stage, a tab per collection (24 Nov 2026, the owner: "combine both") */}
      {shopOpen && <HomeCollections rows={homeRows.filter((r) => r.products.length >= 3)} />}
      <HomeCreate colours={colours} />
      <HomeTeam colours={colours} />
      <HomeSteps />
    </div>
  );
}
