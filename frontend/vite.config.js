import { defineConfig, loadEnv } from "vite";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// One project, two websites (utils/siteUrls.js):
//   npm run build:shop   (--mode shop)   → dist-shop   — the shop, identee.co.in
//   npm run build:admin  (--mode admin)  → dist-admin  — the team's pages, admin.identee.co.in
//   npm run dev / build  (any other mode) → both together on one address, as before (the laptop)
const APPS = {
  shop: "src/apps/ShopApp.jsx",
  admin: "src/apps/AdminApp.jsx",
  all: "src/App.jsx",
};
const GA_ID = "G-DVJZNRPVXM"; // IDENTEE's Google Analytics (the shop only); the owner's new one from 25 Dec 2026, G-NH8YDV5LP9 before
const META_PIXEL_ID = "1864766031328724"; // IDENTEE's Meta (Facebook/Instagram) Pixel (the shop only)

// https://vite.dev/config/
// whenQuiet(job): runs a job in a pause: the page has loaded, and for 1.6 seconds nobody has scrolled, tapped or typed
// (2.5 seconds after loading, when most people start to scroll). After 20 seconds without a pause it runs anyway. One
// job at a time, with a pause between them. (Measured: with 1.2 and 8 seconds the jobs ran in the middle of scrolling.)
const WHEN_QUIET = `(function (w, d) {
        var jobs = [], on = false, last = 0, since = 0;
        ['pointerdown', 'touchmove', 'scroll', 'wheel', 'keydown'].forEach(function (e) {
          w.addEventListener(e, function () { last = Date.now(); }, { passive: true, capture: true });
        });
        function look() {
          var now = Date.now();
          if (!jobs.length) { on = false; return; }
          if (now - last > 1600 || now - since > 20000) { last = since = now; jobs.shift()(); }
          setTimeout(look, 200);
        }
        function start() {
          if (on || !jobs.length) return;
          on = true; since = Date.now(); last = since + 900; look();
        }
        w.whenQuiet = function (job) { jobs.push(job); if (d.readyState === 'complete') start(); };
        w.addEventListener('load', start);
        setTimeout(start, 7000);
      })(window, document);`;

export default defineConfig(({ command, mode }) => {
  const app = mode === "shop" || mode === "admin" ? mode : "all";
  const dir = fileURLToPath(new URL(".", import.meta.url));
  // a build in "shop"/"admin" mode still reads .env.production (the server's VITE_API_URL lives there);
  // a setting given on the command line (VITE_API_URL=… npm run build:shop) wins over both files
  const base = command === "build" && app !== "all" ? loadEnv("production", dir, "VITE_") : {};
  const own = loadEnv(mode, dir, "VITE_");
  const env = { ...base, ...own };
  // (14 Dec 2026) A shop / admin build without the server's address (no .env.production) used to finish quietly with
  // every API call pointing at http://localhost:5000 — uploaded, nobody could log in, shop or pay. It now stops with
  // a message. (A build meant only for this laptop can say so: VITE_ALLOW_LOCAL_API=1 npm run build:shop.)
  if (command === "build" && app !== "all") {
    const api = String(env.VITE_API_URL || "").trim();
    const local = /\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:|\/|$)/i.test(api);
    if ((!api || local) && env.VITE_ALLOW_LOCAL_API !== "1") {
      throw new Error(
        `\n\nThe ${app} website can't be built: VITE_API_URL ${api ? `is "${api}", an address on this laptop` : "is not set"}.\n` +
          "Copy frontend/.env.production.example to frontend/.env.production (it holds the live server's address,\n" +
          "e.g. VITE_API_URL=https://backend.identee.co.in), or give it on the command line, then build again.\n",
      );
    }
  }
  const onLaptop = command === "serve";
  const shopUrl = env.VITE_SHOP_URL || (onLaptop ? "http://localhost:5173" : "https://identee.co.in");
  const adminUrl = env.VITE_ADMIN_URL || (onLaptop ? "http://localhost:5174" : "https://admin.identee.co.in");

  const define = {
    "import.meta.env.VITE_IDENTEE_APP": JSON.stringify(app),
    "import.meta.env.VITE_SHOP_URL": JSON.stringify(shopUrl),
    "import.meta.env.VITE_ADMIN_URL": JSON.stringify(adminUrl),
  };
  for (const [key, value] of Object.entries(base)) {
    if (!(key in own)) define[`import.meta.env.${key}`] = JSON.stringify(value);
  }

  // the admin website's start page: its own name, kept out of search results, and no payment script
  // (Razorpay is only used at the shop's checkout)
  const adminPage = {
    name: "identee-admin-page",
    transformIndexHtml(html) {
      if (app !== "admin") return html;
      return html
        .replace("<title>IDENTEE</title>", '<meta name="robots" content="noindex, nofollow" />\n    <title>IDENTEE Admin</title>')
        .replace(/\s*<script src="https:\/\/checkout\.razorpay\.com\/v1\/checkout\.js"><\/script>/, "");
    },
  };

  // the shop's start page: the Google Analytics tag first in <head> (the user, 31 Oct 2026). Built shop only, so the
  // admin pages and the laptop's test servers are not counted as visits. GA4's enhanced measurement counts each page
  // change in the shop (browser history events), so nothing more is needed for the pages after the first.
  // The Meta Pixel follows it (the user, 31 Oct 2026), exactly as Meta gives it; the Pixel also counts each page
  // change by itself (it listens to the browser history). Its <noscript> picture goes first in <body>.
  // (25 Dec 2026) autoConfig false, before init: with it on, Meta's code reads the boxes of a page by itself (name, email,
  // mobile number) and sends them scrambled for "advanced matching" — tested on the sign-up page. The privacy page says
  // Meta doesn't get these. Page views and the events the shop sends are still counted.
  // (14 Dec 2026) Neither counts the first page when it is /test-visit: that address carries the team's one-time
  // test-mode code (?code=…), which the page itself removes only once the app has started — after these tags ran.
  // (29 Dec 2026, "I am facing some lag") On a slow phone Google's and Meta's code froze the page for 2.5 seconds, just as
  // it was opening. Both now wait until the page has loaded and nobody has touched it for a moment, one after the other
  // (WHEN_QUIET above). What happens before that waits in their own queues and is sent then, so orders and steps are
  // all counted; only a visitor who leaves again within the first seconds is not.
  const shopPage = {
    name: "identee-shop-page",
    transformIndexHtml(html) {
      if (app !== "shop" || command !== "build") return html;
      return html
        .replace(
          "<head>",
          `<head>
    <script>
      ${WHEN_QUIET}
    </script>
    <!-- Google tag (gtag.js) -->
    <script>
      whenQuiet(function () {
        var s = document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtag/js?id=${GA_ID}';
        document.head.appendChild(s);
      });
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());

      // (14 Dec 2026) not on /test-visit: its address holds the team's one-time test-mode code (see TestVisitPage)
      if (location.pathname !== '/test-visit') gtag('config', '${GA_ID}');
    </script>
    <!-- Meta Pixel Code -->
    <script>
      !function(f,b,e,v,n,t,s)
      {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
      n.callMethod.apply(n,arguments):n.queue.push(arguments)};
      if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
      n.queue=[];whenQuiet(function(){t=b.createElement(e);t.async=!0;
      t.src=v;s=b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t,s)})}(window, document,'script',
      'https://connect.facebook.net/en_US/fbevents.js');
      fbq('set', 'autoConfig', false, '${META_PIXEL_ID}'); // (25 Dec 2026) Meta must not read what is typed
      fbq('init', '${META_PIXEL_ID}');
      if (location.pathname !== '/test-visit') fbq('track', 'PageView'); // (14 Dec 2026) not with the test code
    </script>
    <!-- End Meta Pixel Code -->`,
        )
        .replace(
          /<body([^>]*)>/,
          `<body$1>
    <noscript><img height="1" width="1" style="display:none"
      src="https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1"
    /></noscript>`,
        );
    },
  };

  // the design room's files, for apps/shopRoutes.jsx: the shop pages download them quietly without running them
  const roomFiles = {
    name: "identee-room-files",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const all = Object.values(ctx?.bundle || {});
        const room = all.find((c) => c.type === "chunk" && /\/studio\/StudioRoute\.jsx$/.test(String(c.facadeModuleId || "").replace(/\\/g, "/")));
        if (!room) return html;
        const files = [room.fileName, ...room.imports, ...(room.viteMetadata?.importedCss || [])].filter((f, i, a) => a.indexOf(f) === i && !html.includes(f));
        return html.replace("</head>", `  <meta name="identee-room" content="${files.map((f) => `/${f}`).join(" ")}" />\n  </head>`);
      },
    },
  };

  return {
    plugins: [react(), tailwindcss(), adminPage, shopPage, roomFiles],
    // main.jsx imports "@identee-app": the shop, the admin, or both, depending on the mode
    resolve: { alias: { "@identee-app": fileURLToPath(new URL(APPS[app], import.meta.url)) } },
    define,
    // the shop and the admin test servers run side by side: each keeps its own prepared libraries (sharing one
    // folder, each kept redoing it and the other's pages failed to load — "Outdated Optimize Dep")
    cacheDir: app === "all" ? "node_modules/.vite" : `node_modules/.vite-${app}`,
    assetsInclude: ["**/*.glb"],
    // jszip is only loaded when an admin downloads print files; listing it here
    // stops the dev server from reloading the page the first time that happens
    optimizeDeps: { include: ["jszip"] },
  };
});
