// controllers/shopController.js
//
// The customer's ready-made shop: one card per product (all colours of a
// productGroupId together), with filters and the options to filter by.
// Only live products (not hidden) whose style belongs to an active
// storefront category are shown — the same rule as the category pages.
// Shop your IDENTEE (the client, 30 Oct 2026): no Men / Women split — a Studio tee listed in both is ONE card
// (Unisex), grouped into collections ("SCENE · …"), filtered by Unisex / Men / Women; only dark colours and White.
import crypto from "crypto";
import asyncHandler from "express-async-handler";
import Product, { LIVE } from "../models/productModel.js";
import Category from "../models/categoryModel.js";
import ReadyDesign from "../models/readyDesignModel.js";
import GarmentType from "../models/garmentTypeModel.js";
import { applySubscriptionPrice } from "../utils/applySubscriptionPrice.js";
import { collectionOf, collectionTitle } from "../utils/shopRules.js";
import { shopRulesNow } from "../utils/shopStyles.js";
import { backFirst, studioPrice, wearerFor } from "../services/studioService.js";
import { readCollections, withSettings } from "../utils/shopCollections.js";
import { twinKeys } from "../utils/shopTwins.js";

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL", "4XL", "5XL", "FREE SIZE"];
const sizeRank = (s) => {
  const kids = /^(\d+)(?:\s*-\s*\d+)?\s*(?:y|yrs?|years)?$/i.exec(String(s)); // "4-6", "10-12" (kids) come first
  if (kids) return -100 + Number(kids[1]);
  const i = SIZE_ORDER.indexOf(String(s).toUpperCase());
  return i === -1 ? 100 : i;
};
export const sortSizes = (list) => [...list].sort((a, b) => sizeRank(a) - sizeRank(b) || String(a).localeCompare(String(b)));

const norm = (s) => String(s || "").trim().toLowerCase();
const stockOf = (d) => (d.productdetails?.stockBySize || []).reduce((n, s) => n + (s.stock || 0), 0);
const titleCase = (s) => String(s || "").trim().replace(/\s+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const SORTS = {
  newest: (a, b) => b.createdAt - a.createdAt,
  popular: (a, b) => b.soldCount - a.soldCount || b.createdAt - a.createdAt,
  price_asc: (a, b) => a.price - b.price,
  price_desc: (a, b) => b.price - a.price,
  discount: (a, b) => b.discount - a.discount || a.price - b.price,
};

// @desc   Ready-made products, one card per product
// @route  GET /api/shop/products?category=&collection=&style=&gender=&size=&color=&maxPrice=&q=&sort=&page=&limit=&exclude=&featured=1
// @access Public (optional login for member prices)
export const listShopProducts = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(48, Math.max(1, parseInt(req.query.limit, 10) || 12));
  const sort = SORTS[req.query.sort] ? req.query.sort : "newest";

  // which styles are in the shop (and which category each belongs to)
  const active = await Category.find({ isActive: true })
    .sort({ displayOrder: 1, name: 1 })
    .select("name slug styles comingSoon")
    .lean();
  const fixed = req.query.category ? active.find((c) => c.slug === String(req.query.category).toLowerCase()) : null;
  if (req.query.category && !fixed) return res.status(404).json({ message: "Category not found" });
  // "coming soon" categories are left out of the all-products shop
  const categories = fixed ? [fixed] : active.filter((c) => !c.comingSoon);
  // which category a product belongs to — decided against EVERY active category, so a product lands in exactly one
  // whatever page asks (27 Oct 2026): the category name written on it first (Men and Women can both have
  // "Oversized"); the style only decides for products that carry no known category name. Then the page's scope.
  const categoryByName = new Map(active.map((c) => [norm(c.name), c]));
  const categoryOfStyle = new Map();
  for (const c of active) for (const s of c.styles) if (!categoryOfStyle.has(norm(s))) categoryOfStyle.set(norm(s), c);
  const inPage = new Set(categories.map((c) => c.slug));
  const ownCategory = (d) => categoryByName.get(norm(d.productdetails?.category)) || categoryOfStyle.get(norm(d.productdetails?.garmentStyle)) || null;
  const categoryOf = (d) => {
    const c = ownCategory(d);
    return c && inPage.has(c.slug) ? c : null;
  };
  const wearerOf = (d) => wearerFor(`${ownCategory(d)?.name || ""} ${ownCategory(d)?.slug || ""}`);

  // every live colour document on sale: each style's colours are the admin's (Admin → Shop your IDENTEE → Styles,
  // utils/shopStyles.js — until set: only dark colours and White, no Royal Blue on Round Neck)
  const rules = await shopRulesNow();
  const all = (
    await Product.find(LIVE)
      .select("brandname description price oldPrice discount images productGroupId productdetails rating numReviews soldCount createdAt isFeatured readyDesign")
      .lean()
  ).filter((d) => rules.colourShown(d.productdetails?.color, d.productdetails?.garmentStyle, d.productdetails?.gender));
  // a Studio tee (printed to order) opens its own page: its slug goes on the card. Its price is worked out here from
  // its garment (Round Neck ₹499, Oversized ₹699), so a tee saved before a price change shows the right price.
  const designIds = [...new Set(all.filter((d) => d.readyDesign).map((d) => String(d.readyDesign)))];
  const designs = designIds.length ? await ReadyDesign.find({ _id: { $in: designIds } }).select("slug priceInr garmentType product.oldPrice elements.side elements.fixed elements.type elements.src").lean() : [];
  const garments = designs.length ? await GarmentType.find({ key: { $in: [...new Set(designs.map((r) => r.garmentType))] } }).select("key basePrice comparePrice").lean() : [];
  const designOf = new Map();
  // art: which picture the tee sells by (a short key of its big back picture, else its first picture) — tees that
  // share it (the same Ayyappa back with another front logo) are told apart, so a card or a row doesn't show it twice
  const artOf = (r) => {
    const pics = (r.elements || []).filter((e) => e.type === "image" && e.src);
    const main = (backFirst(r) && pics.find((e) => e.side === "back")) || pics[0];
    return main ? crypto.createHash("sha1").update(String(main.src)).digest("hex").slice(0, 10) : null;
  };
  for (const r of designs) designOf.set(String(r._id), { slug: r.slug, back: backFirst(r), art: artOf(r), ...(await studioPrice(r, garments.find((g) => g.key === r.garmentType))) });
  const artOfDoc = (d) => (d.readyDesign && designOf.get(String(d.readyDesign))?.art) || null;
  // (24 Nov 2026, the owner on the Ayyappa collection: "make the front 4 with black tees") how well a colour shows a
  // collection off: a dark tee before a White one, and a tee sold by its big back picture before a words-only one
  const showcase = (d) => (norm(d.productdetails?.color) === "white" ? 0 : 2) + (d.readyDesign && designOf.get(String(d.readyDesign))?.back ? 1 : 0);
  for (const d of all) {
    const r = d.readyDesign && designOf.get(String(d.readyDesign));
    if (!r?.price) continue;
    d.price = r.price;
    d.oldPrice = r.oldPrice || r.price;
  }

  // who a product is for: a Studio tee listed for both men and women is Unisex; else its category's wearer
  const wearers = new Map(); // design id → Set of "man" / "woman"
  for (const d of all) {
    if (!d.readyDesign) continue;
    if (!wearers.has(String(d.readyDesign))) wearers.set(String(d.readyDesign), new Set());
    if (wearerOf(d)) wearers.get(String(d.readyDesign)).add(wearerOf(d));
  }
  const genderOf = (d) => {
    const set = d.readyDesign ? wearers.get(String(d.readyDesign)) : new Set([wearerOf(d)].filter(Boolean));
    if (set?.size === 1) return set.has("man") ? "Men" : "Women";
    if (set?.size === 2) return "Unisex";
    const g = norm(d.productdetails?.gender);
    return g.startsWith("wom") || g.startsWith("girl") ? "Women" : g.startsWith("men") || g.startsWith("boy") ? "Men" : "Unisex";
  };
  // one card per tee and style: a Studio tee in two categories is one card (its colours from both)
  // (25 Nov 2026, the owner: "remove all styles it confuses like repeating the same design") and a design made as a
  // Men's tee and a Women's tee of one style (two Studio designs, one name: Ayyappa Round Neck) is one card too, here
  // on the server — joined in the browser only when both landed on the same page of 48, they showed twice live
  const twinOf = twinKeys(
    [...new Map(all.filter((d) => d.readyDesign).map((d) => [String(d.readyDesign), d])).values()].map((d) => ({
      id: String(d.readyDesign),
      name: d.brandname,
      style: d.productdetails?.garmentStyle,
      gender: genderOf(d),
    })),
  );
  const cardKey = (d) => (d.readyDesign ? twinOf.get(String(d.readyDesign)) || `${d.readyDesign}|${norm(d.productdetails?.garmentStyle)}` : d.productGroupId);
  // a pair card's two halves, for its Men / Women buttons ({ gender, p } as utils/shopPairs.js in the browser makes them)
  const half = (d) => ({
    _id: d._id,
    brandname: d.brandname,
    gender: genderOf(d),
    category: ownCategory(d) ? { name: ownCategory(d).name, slug: ownCategory(d).slug } : null,
    colors: [{ _id: d._id, name: d.productdetails?.color }],
    readyDesignSlug: designOf.get(String(d.readyDesign))?.slug || null,
  });
  const pairOf = (docs, rep) => {
    if (!rep.readyDesign || !twinOf.has(String(rep.readyDesign))) return null;
    const pick = (g) => [...docs].filter((d) => genderOf(d) === g).sort((a, b) => (norm(a.productdetails?.color) === norm(rep.productdetails?.color) ? -1 : 0) - (norm(b.productdetails?.color) === norm(rep.productdetails?.color) ? -1 : 0))[0];
    const m = pick("Men");
    const w = pick("Women");
    return m && w ? [{ gender: "Men", p: half(m) }, { gender: "Women", p: half(w) }] : null;
  };

  // ?collection=scene: one collection's tees; "none": the tees with no collection name
  const collection = norm(req.query.collection);
  const inScope = all.filter((d) => categoryOf(d) && (!collection || (collectionOf(d.brandname) || "none") === collection));

  // filters
  const style = norm(req.query.style);
  const gender = norm(req.query.gender);
  const size = String(req.query.size || "").trim();
  const color = norm(req.query.color);
  const maxPrice = Number(req.query.maxPrice) || 0;
  const q = norm(req.query.q);
  const exclude = String(req.query.exclude || "");
  const excluded = new Set(exclude ? inScope.filter((d) => d.productGroupId === exclude).map(cardKey) : []);
  const featuredOnly = req.query.featured === "1";
  // ?any=1 (the shop's Ask bar, 11 Nov 2026): a tee matching ANY of the words is shown, the best matches first
  const anyWord = req.query.any === "1";
  const wordHits = new Map();
  const matches = inScope.filter((d) => {
    const pd = d.productdetails || {};
    if (style && norm(pd.garmentStyle) !== style) return false;
    if (gender && norm(genderOf(d)) !== gender) return false;
    if (color && norm(pd.color) !== color) return false;
    if (size && !(pd.stockBySize || []).some((s) => s.size === size && s.stock > 0)) return false;
    if (maxPrice && d.price > maxPrice) return false;
    if (excluded.has(cardKey(d))) return false;
    if (featuredOnly && !d.isFeatured) return false;
    if (q) {
      const hay = [d.brandname, pd.garmentStyle, pd.color, pd.fabric, categoryOf(d)?.name, genderOf(d), d.description].map(norm).join(" ");
      const words = q.split(/\s+/);
      const hits = words.filter((w) => hay.includes(w)).length;
      if (anyWord ? hits === 0 : hits < words.length) return false;
      if (anyWord) wordHits.set(cardKey(d), Math.max(wordHits.get(cardKey(d)) || 0, hits));
    }
    return true;
  });

  // group colours into products; a colour that is in two categories counts once (the women's category's pictures
  // first when the Women filter is on, the men's with Men, else the first category's)
  const wanted = gender === "women" ? "woman" : gender === "men" ? "man" : null;
  const rank = (d) => (wanted && wearerOf(d) === wanted ? 0 : 1000) + Math.max(0, active.indexOf(ownCategory(d)));
  const byRank = (a, b) => rank(a) - rank(b) || a.createdAt - b.createdAt;
  const groupBy = (docs) => {
    const map = new Map();
    for (const d of docs) {
      if (!map.has(cardKey(d))) map.set(cardKey(d), []);
      map.get(cardKey(d)).push(d);
    }
    return map;
  };
  const byCard = groupBy(inScope);
  const matchedCards = groupBy(matches);
  const oneEach = (docs) => {
    const seen = new Set();
    return [...docs].sort(byRank).filter((d) => {
      const n = norm(d.productdetails?.color);
      if (seen.has(n)) return false;
      seen.add(n);
      return true;
    });
  };

  const shownBy = new Map(); // card -> showcase() of the colour it shows
  const cards = [...matchedCards.entries()].map(([key, hits]) => {
    const docs = byCard.get(key);
    const colours = oneEach(docs).sort((a, b) => a.createdAt - b.createdAt);
    // the card shows the first matching colour (the one you filtered for)
    const rep = [...hits].sort(byRank)[0];
    shownBy.set(key, showcase(rep));
    const priced = applySubscriptionPrice(rep, req.user);
    const cat = categoryOf(rep);
    return {
      _id: rep._id,
      groupId: rep.productGroupId,
      key,
      brandname: rep.brandname,
      price: rep.price,
      oldPrice: rep.oldPrice,
      discount: rep.oldPrice > rep.price ? Math.round(((rep.oldPrice - rep.price) / rep.oldPrice) * 100) : 0,
      subscriptionPrice: priced.subscriptionPrice,
      images: (rep.images || []).slice(0, 2),
      garmentStyle: rep.productdetails?.garmentStyle,
      category: cat ? { name: cat.name, slug: cat.slug } : null,
      gender: genderOf(rep),
      collection: collectionOf(rep.brandname) || "none",
      color: rep.productdetails?.color,
      colors: colours.map((c) => ({ _id: c._id, name: c.productdetails?.color, image: c.images?.[0] || null })),
      inStock: docs.some((c) => stockOf(c) > 0),
      rating: rep.rating || 0,
      numReviews: rep.numReviews || 0,
      soldCount: docs.reduce((n, c) => n + (c.soldCount || 0), 0),
      createdAt: Math.max(...docs.map((c) => new Date(c.createdAt).getTime())),
      featured: !!rep.isFeatured,
      customisable: !!rep.readyDesign, // a Studio tee: the customer can change it in the design room
      readyDesignSlug: rep.readyDesign ? designOf.get(String(rep.readyDesign))?.slug || null : null,
      art: artOfDoc(rep),
      ...(pairOf(docs, rep) ? { pair: pairOf(docs, rep) } : {}),
    };
  });
  cards.sort(SORTS[sort]);
  if (anyWord && q) cards.sort((a, b) => (wordHits.get(b.key) || 0) - (wordHits.get(a.key) || 0));
  // one collection, newest first: its black picture tees lead (the owner, 24 Nov 2026 — see showcase)
  // (and each picture once before its other front logos: Darshanam, Guardian Fire … then the second Darshanam)
  if (collection && collection !== "none" && sort === "newest" && !q) {
    const seenArt = new Set();
    const again = new Map(cards.map((c) => [c.key, c.art ? (seenArt.has(c.art) ? 1 : (seenArt.add(c.art), 0)) : 0]));
    cards.sort((a, b) => (shownBy.get(b.key) || 0) - (shownBy.get(a.key) || 0) || again.get(a.key) - again.get(b.key));
  }
  // in-stock first, keeping the chosen order within each part
  cards.sort((a, b) => Number(b.inStock) - Number(a.inStock));
  // a collection theme's pinned tees first (?pin=slug1,slug2 — Collection themes, 1 Dec 2026), in the admin's order
  const pins = String(req.query.pin || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12);
  if (pins.length) {
    // (a Men's + Women's card is pinned by either one's slug; and a design pinned on one style — Oversized — leads on
    //  the others too: matched by its design name, "AYYAPPA · English Saranam – Men's" = "english saranam")
    const designName = (n) => norm(String(n || "").split(" · ").slice(1).join(" · ").replace(/\s*[–-]\s*(men'?s|women'?s)\b.*$/i, "") || n);
    const pinned = await ReadyDesign.find({ slug: { $in: pins } }).select("slug name").lean();
    const nameAt = new Map();
    for (const r of pinned) {
      const n = designName(r.name);
      const i = pins.indexOf(r.slug);
      if (n && (!nameAt.has(n) || nameAt.get(n) > i)) nameAt.set(n, i);
    }
    const slugsOf = (c) => [c.readyDesignSlug, ...(c.pair || []).map((x) => x.p?.readyDesignSlug)].filter(Boolean);
    const at = (c) =>
      Math.min(pins.length, nameAt.get(designName(c.brandname)) ?? pins.length, ...slugsOf(c).map((sl) => (pins.indexOf(sl) < 0 ? pins.length : pins.indexOf(sl))));
    cards.sort((a, b) => at(a) - at(b)); // (a stable sort: the rest keep their order)
  }
  // a collection's "Make your own" tee (the plain GTA tee a customer puts their own photo on, 23 Nov 2026) comes first
  const ownTee = (c) => Number(/·\s*make your own\s*$/i.test(c.brandname || ""));
  cards.sort((a, b) => ownTee(b) - ownTee(a));

  const total = cards.length;
  const items = cards.slice((page - 1) * limit, page * limit).map((c) => ({ ...c, createdAt: new Date(c.createdAt) }));

  // filter options from everything in scope (so a filter never hides the others)
  const facetDocs = inScope;
  const countCards = (docs) => new Set(docs.map(cardKey)).size;
  // the colours and Unisex / Men / Women within the chosen style (Round Neck has no Bottle Green to offer)
  const styleDocs = style ? facetDocs.filter((d) => norm(d.productdetails?.garmentStyle) === style) : facetDocs;
  const colourNames = new Map();
  for (const d of styleDocs) {
    const n = norm(d.productdetails?.color);
    if (n && !colourNames.has(n)) colourNames.set(n, titleCase(d.productdetails.color));
  }
  const prices = facetDocs.map((d) => d.price).filter((p) => p > 0);
  // the collections ("none" = tees with no collection name): how many tees, its styles, and a few tees' pictures for its card
  const collections = new Map();
  // (the card's four pictures: the newest designs, black picture tees first — showcase)
  for (const d of all.filter((x) => categoryOf(x)).sort((a, b) => showcase(b) - showcase(a) || b.createdAt - a.createdAt)) {
    const key = collectionOf(d.brandname) || "none";
    if (!collections.has(key)) collections.set(key, { key, name: collectionTitle(d.brandname), docs: [], styles: new Set(), photos: [], tees: new Set() });
    const c = collections.get(key);
    c.docs.push(d);
    if (d.productdetails?.garmentStyle) c.styles.add(d.productdetails.garmentStyle);
    const art = artOfDoc(d);
    if (!c.tees.has(norm(d.brandname)) && !(art && c.tees.has(art)) && d.images?.[0] && c.photos.length < 4) {
      c.tees.add(norm(d.brandname));
      if (art) c.tees.add(art);
      c.photos.push(d.images[0]);
    }
  }
  res.json({
    items,
    total,
    page,
    pages: Math.ceil(total / limit),
    facets: {
      categories: fixed
        ? []
        : categories
            .map((c) => ({ name: c.name, slug: c.slug, count: countCards(facetDocs.filter((d) => categoryOf(d)?.slug === c.slug)) }))
            .filter((c) => c.count > 0),
      // (the admin's names, text, order and home page picks: Manage the shop, 24 Nov 2026)
      collections: withSettings(
        [...collections.values()].map((c) => ({ key: c.key, name: c.name, count: countCards(c.docs), styles: rules.sortStyles([...c.styles]), photos: c.photos })),
        await readCollections(),
      ),
      // in the admin's order (Styles: Oversized 1, Round Neck 2 …)
      styles: rules.sortStyles([...new Set(facetDocs.map((d) => d.productdetails?.garmentStyle).filter(Boolean))]),
      genders: ["Unisex", "Men", "Women"]
        .map((name) => ({ name, count: countCards(styleDocs.filter((d) => genderOf(d) === name)) }))
        .filter((g) => g.count > 0),
      sizes: sortSizes([...new Set(facetDocs.flatMap((d) => (d.productdetails?.stockBySize || []).filter((s) => s.stock > 0).map((s) => s.size)))]),
      colors: [...colourNames.values()].sort(),
      priceMin: prices.length ? Math.min(...prices) : 0,
      priceMax: prices.length ? Math.max(...prices) : 0,
    },
  });
});
