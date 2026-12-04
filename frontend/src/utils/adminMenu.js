// utils/adminMenu.js
//
// The admin menu in one place: 9 sections, each pointing at the pages
// that already exist. Sidebar and top bar both read from here.
// Hidden until built (routes still exist): /admin/transactions (Payments),
// /admin/sellers — both are empty placeholders.

export const ADMIN_MENU = [
  {
    key: "home",
    label: "Home",
    icon: "home",
    to: "/admin/dashboard",
    match: ["/admin/dashboard", "/admin/reports"],
  },
  {
    key: "orders",
    label: "Orders",
    icon: "orders",
    to: "/admin/orders",
    children: [
      { to: "/admin/orders", label: "All orders" },
      { to: "/admin/print-sheets", label: "Print sheets" },
      { to: "/admin/invoices", label: "Invoices" },
      { to: "/admin/shipping", label: "Shipping rates" },
    ],
  },
  {
    key: "customizable",
    label: "Create your IDENTEE",
    icon: "customizable",
    to: "/admin/customizable",
    match: ["/admin/customizable"],
  },
  {
    key: "readymade",
    label: "Shop your IDENTEE",
    icon: "readymade",
    to: "/admin/products",
    children: [
      { to: "/admin/shop-add", label: "Add a tee" }, // two pictures in, the styles ticked (25 Nov 2026)
      { to: "/admin/shop-add-many", label: "Add many tees" }, // a whole collection: name-front / name-back pictures (25 Nov 2026)
      { to: "/admin/shop-drafts", label: "Check and show" }, // new tees wait here until shown (25 Nov 2026)
      { to: "/admin/shop-manage", label: "Manage the shop" }, // styles, colours, prices, collections (24 Nov 2026)
      { to: "/admin/shop-themes", label: "Collection themes" }, // each collection's own look, AI or ready-made (1 Dec 2026)
      { to: "/admin/shop-styles", label: "Styles" }, // the kinds of tee sold: Oversized, Round Neck, a new one (25 Nov 2026)
      { to: "/admin/products", label: "All products" },
      // (the Collection maker — many tees from one prompt — is parked since 25 Oct 2026: the Studio does the job;
      //  its code stays in pages/admin/CollectionMakerPage.jsx for a later "rough drafts" feature)
      // (stock items — "Add a product" / "Add many (spreadsheet)" — are off the menu since 25 Nov 2026: the owner said Shop your
      //  IDENTEE is only for printed design tees; the pages stay at /admin/upload-product and /admin/bulk-upload)
    ],
  },
  {
    // the Studio (one tee by hand, AI pictures on request) and trying the shop as a customer — a section of its own
    // since 5 Nov 2026 (it was under Shop your IDENTEE): the team designs, checks print files and tests here
    key: "studio",
    label: "Design Studio",
    icon: "studio",
    to: "/admin/studio",
    children: [
      { to: "/admin/studio", label: "Studio (design a tee)" },
      { to: "/admin/test-mode", label: "Test as a customer" },
      { to: "/admin/design-help", label: "Help requests" },
      { to: "/admin/trends", label: "Trends" }, // "Trending now": the looks a photo is redrawn in (23 Nov 2026)
    ],
  },
  {
    key: "library",
    label: "Design library",
    icon: "library",
    to: "/admin/art-designs",
    children: [
      { to: "/admin/art-designs", label: "Designs" },
      { to: "/admin/art-categories", label: "Design groups" },
      { to: "/admin/art-bulk-upload", label: "Add many designs" },
    ],
  },
  {
    key: "storefront",
    label: "Storefront",
    icon: "storefront",
    to: "/admin/categories",
    children: [
      { to: "/admin/categories", label: "Categories" },
      { to: "/admin/offer-banner", label: "Offer banner" },
      { to: "/admin/video-banner", label: "Video banner" },
      { to: "/admin/offers", label: "Coupons" },
      { to: "/admin/reviews", label: "Reviews" },
      { to: "/admin/wall", label: "IDENTEE Wall" }, // customers' own designs: approve, comments, reports (4 Dec 2026)
    ],
  },
  {
    key: "customers",
    label: "Customers",
    icon: "customers",
    to: "/admin/users",
    children: [
      { to: "/admin/users", label: "All customers" },
      { to: "/admin/subscribers", label: "Subscribers" },
      { to: "/admin/waitlist", label: "Notify me list" },
      { to: "/admin/subscriptions", label: "Subscription plans" },
    ],
  },
  {
    key: "settings",
    label: "Settings",
    icon: "settings",
    to: "/admin/settings",
  },
];

const startsWith = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);

// Which section (and page) does this URL belong to?
export function findMenuSection(pathname) {
  for (const section of ADMIN_MENU) {
    const prefixes = [
      ...(section.match || [section.to]),
      ...(section.children || []).map((c) => c.to),
    ];
    if (prefixes.some((p) => startsWith(pathname, p))) return section;
  }
  return null;
}

export function findMenuPage(pathname) {
  const section = findMenuSection(pathname);
  if (!section) return null;
  const page = (section.children || []).find((c) => startsWith(pathname, c.to));
  return { section, page };
}

// Where "← Back" goes: one level UP, not the previous page in the browser's history (after opening an invoice,
// Back on Orders went to the invoice — 21 Oct 2026). The client's rule, for every section:
//   a page inside a list (one invoice, one customer, editing a product) → that list
//   a section's other pages (Invoices, Print sheets, Shipping rates)     → the section's main page (Orders)
//   the section's main page (Orders, All customers, Designs…)            → the admin Home
export function backTarget(pathname) {
  const where = findMenuPage(pathname);
  if (!where) return "/admin/dashboard";
  const main = where.section.to;
  const base = where.page?.to || (where.section.match || [main]).find((p) => startsWith(pathname, p)) || main;
  const here = pathname.replace(/\/+$/, "");
  if (here !== base) return base;
  if (base !== main) return main;
  return "/admin/dashboard";
}
