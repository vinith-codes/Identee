// apps/shopRoutes.jsx — the shop's pages (identee.co.in): the customer side of IDENTEE.
// Used by the shop website (apps/ShopApp.jsx) and by the both-together website on the laptop (App.jsx), so a page
// is added in one place only. shopRoutes() returns <Route> elements to put inside <Routes>.
/* eslint-disable react-refresh/only-export-components -- a list of pages, not a page: editing it reloads the page in dev */
import { lazy, Suspense, useEffect } from "react";
import { Route, Navigate, Link, Outlet, useLocation, useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import SiteFooter from "../components/SiteFooter";
import MobileTabBar from "../components/MobileTabBar";
import ScrollToTop from "../components/ScrollToTop";
import Home from "../pages/Home";
import { PageLoading, PrivateRoute } from "./common";

const LoginPage = lazy(() => import("../pages/LoginPage"));
const TestVisitPage = lazy(() => import("../pages/TestVisitPage")); // the admin website's "Test as a customer" lands here (5 Nov 2026)
const CategoryProductsPage = lazy(() => import("../pages/CategoryProductsPage"));
const SingleProductPage = lazy(() => import("../pages/SingleProductPage"));
// The design studio (3D + editor libraries) loads only when it is opened.
// (the design room is big — about 360 KB to download — so the shop pages fetch it in the background, below:
// tapping "Start designing" then opens it soon instead of leaving the old page on screen while it downloads)
const loadStudio = () => import("../studio/StudioRoute");
const StudioRoute = lazy(loadStudio);
const BuyNowPage = lazy(() => import("../pages/BuyNowPage"));
const FavoritesPage = lazy(() => import("../pages/FavoritesPage"));
const CartPage = lazy(() => import("../pages/CartPage"));
const Account = lazy(() => import("../pages/Account"));
const CustomizablePage = lazy(() => import("../pages/CustomizablePage"));
const ReadyMadePage = lazy(() => import("../pages/ReadyMadePage"));
const ReadyDesignPage = lazy(() => import("../pages/ReadyDesignPage")); // one IDENTEE design (25 Oct 2026)
const CollectionPage = lazy(() => import("../pages/CollectionPage")); // one collection, e.g. SCENE (30 Oct 2026)
const TeamOrdersPage = lazy(() => import("../pages/TeamOrdersPage"));
const GroupPage = lazy(() => import("../pages/GroupPage")); // a group link: friends vote and fill in name + size (11 Nov 2026)
const CheckoutPage = lazy(() => import("../pages/CheckoutPage"));
const OrderSuccessPage = lazy(() => import("../pages/OrderSuccessPage"));
const MyOrdersPage = lazy(() => import("../pages/MyOrderPage"));
const MyDesignsPage = lazy(() => import("../pages/MyDesignsPage"));
const AboutUs = lazy(() => import("../pages/AboutUs"));
const PolicyPage = lazy(() => import("../pages/PolicyPage"));
const ContactUs = lazy(() => import("../pages/ContactUs"));
// IDENTEE Wall (4 Dec 2026): customers post the tees they designed; everyone browses, saves to boards, orders them as they are
const WallPage = lazy(() => import("../pages/wall/WallPage"));
const WallPostPage = lazy(() => import("../pages/wall/WallPostPage"));
const WallMakerPage = lazy(() => import("../pages/wall/WallMakerPage"));
const WallBoardPage = lazy(() => import("../pages/wall/WallBoardPage"));
const WallMePage = lazy(() => import("../pages/wall/WallMePage"));

// On the home page, the light customer pages download quietly in the background, so the first tap is instant.
// (Only small pages: the Design Room downloads when it is opened.)
const preloadCustomerPages = () => {
  const go = () => {
    import("../pages/CustomizablePage");
    import("../pages/TeamOrdersPage");
    import("../pages/CartPage");
    import("../pages/LoginPage");
  };
  if ("requestIdleCallback" in window) window.requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 2500);
};
if (typeof window !== "undefined") {
  if (document.readyState === "complete") preloadCustomerPages();
  else window.addEventListener("load", preloadCustomerPages, { once: true });
}

// /customize/choose-product?category=x  →  /customizable?category=x
function LegacyChooseProduct() {
  const [params] = useSearchParams();
  const category = params.get("category");
  return <Navigate to={`/customizable${category ? `?category=${encodeURIComponent(category)}` : ""}`} replace />;
}

// old "All products" address → the ready-made categories
function ToReadyMade() {
  return <Navigate to="/ready-made" replace />;
}

// An address that doesn't exist: shown inside the shop's menu and footer, with a way on (never a dead end)
const NotFound = () => (
  <main style={{ minHeight: "60vh", display: "grid", placeItems: "center", padding: "56px 24px", background: "#FBF8F1", fontFamily: "'Inter', 'Helvetica Neue', Arial, sans-serif", color: "#15130F" }}>
    <div style={{ maxWidth: 460, textAlign: "center" }}>
      <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.22em", color: "#9C7A22", textTransform: "uppercase" }}>Page not found</p>
      <h1 style={{ margin: "12px 0 0", fontFamily: "'Bricolage Grotesque', 'Helvetica Neue', Arial, sans-serif", fontWeight: 800, fontSize: "clamp(26px, 6vw, 36px)", lineHeight: 1.12, textWrap: "balance" }}>
        We can’t find that page
      </h1>
      <p style={{ margin: "12px 0 0", fontSize: 15, lineHeight: 1.6, color: "#6F6A60" }}>
        The link may be old or mistyped. Everything is still here — pick where to go next.
      </p>
      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 24 }}>
        <Link to="/" style={{ padding: "12px 22px", borderRadius: 999, background: "#15130F", color: "#fff", fontWeight: 700, fontSize: 14, textDecoration: "none" }}>Go to the home page</Link>
        <Link to="/customizable" style={{ padding: "12px 22px", borderRadius: 999, border: "1.5px solid #15130F", color: "#15130F", fontWeight: 700, fontSize: 14, textDecoration: "none" }}>Create your IDENTEE</Link>
      </div>
    </div>
  </main>
);

// ── Customer layout: Navbar + page content (+ the phones' bottom bar) ──────
// (29 Dec 2026, "I am facing some lag") A few seconds after any shop page had loaded, the design room was fetched AND
// started in the background, with its 1.7 MB 3D tee: on a slow phone the page froze for most of a second, just when
// somebody was reading or opening the menu. Now the pages only download its code, without running it. It starts
//   · on the pages where the tee is picked (the next tap opens the room), as before
//   · when a finger goes down on a link into the room, wherever that is
const PICK_PAGES = ["/customizable", "/team-orders"];
let roomDownloaded = false;
const downloadRoom = () => {
  if (roomDownloaded || navigator.connection?.saveData) return;
  roomDownloaded = true;
  const files = document.querySelector('meta[name="identee-room"]')?.content.split(" ").filter(Boolean) || []; // (vite.config.js)
  files.forEach((f) => fetch(f, { priority: "low" }).then((r) => r.blob()).catch(() => {})); // into the browser's own store
};
const whenQuiet = (job) => (window.whenQuiet || ((fn) => setTimeout(fn, 2500)))(job); // (index.html, vite.config.js)
const usePreloadStudio = () => {
  const picking = PICK_PAGES.includes(useLocation().pathname);
  useEffect(() => {
    if (!picking) {
      whenQuiet(downloadRoom);
      return undefined;
    }
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1));
    const timer = setTimeout(() => idle(() => loadStudio().catch(() => {})), 1500);
    return () => clearTimeout(timer);
  }, [picking]);
  useEffect(() => {
    const down = (e) => {
      const link = e.target.closest?.("a[href]");
      if (link && link.origin === window.location.origin && link.pathname.startsWith("/customize/")) loadStudio().catch(() => {});
    };
    document.addEventListener("pointerdown", down, { passive: true });
    return () => document.removeEventListener("pointerdown", down);
  }, []);
};

const CustomerLayout = () => {
  usePreloadStudio();
  return (
    <>
      <ScrollToTop />
      <Navbar />
      <Suspense fallback={<PageLoading />}>
        <Outlet />
      </Suspense>
      <SiteFooter />
      <MobileTabBar />
    </>
  );
};

/**
 * The shop's routes.
 * @param Guest  wraps the login page: what a person who is already logged in sees there (it differs per website)
 */
export function shopRoutes({ Guest }) {
  return (
    <>
      {/* Public: auth pages (only for guests) */}
      <Route
        path="/login"
        element={
          <Guest>
            <LoginPage />
          </Guest>
        }
      />
      {/* the admin website's "Test as a customer" opens the shop here with a one-time code */}
      <Route
        path="/test-visit"
        element={
          <Suspense fallback={<PageLoading />}>
            <TestVisitPage />
          </Suspense>
        }
      />
      {/* Login is OTP-only: sign-up and password reset happen on /login */}
      <Route path="/register" element={<Navigate to="/login" replace />} />
      <Route path="/forgot-password" element={<Navigate to="/login" replace />} />
      <Route path="/reset-password" element={<Navigate to="/login" replace />} />

      {/* The 3D Design Room is full-screen (its own top bar); falls back to the flat studio */}
      <Route
        path="/customize/:type"
        element={
          <Suspense fallback={<div style={{ minHeight: "60vh", display: "grid", placeItems: "center", color: "#7A7062" }}>Opening the design room…</div>}>
            <StudioRoute />
          </Suspense>
        }
      />
      {/* Everything with the Navbar — Home is PUBLIC (no login required) */}
      <Route element={<CustomerLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/about-us" element={<AboutUs />} />
        {/* the policy pages (Razorpay checks these before live payments) */}
        <Route path="/terms" element={<PolicyPage />} />
        <Route path="/privacy-policy" element={<PolicyPage />} />
        <Route path="/refund-policy" element={<PolicyPage />} />
        <Route path="/shipping-policy" element={<PolicyPage />} />
        <Route path="/contact-us" element={<ContactUs />} />
        <Route path="/category/:categoryName" element={<CategoryProductsPage />} />
        <Route path="/customizable" element={<CustomizablePage />} />
        <Route path="/ready-made" element={<ReadyMadePage />} />
        <Route path="/ready-made/design/:slug" element={<ReadyDesignPage />} />
        <Route path="/ready-made/:collection" element={<CollectionPage />} />
        <Route path="/team-orders" element={<TeamOrdersPage />} />
        {/* a group link from the design room's Assistant: open to everyone, no login */}
        <Route path="/g/:token" element={<GroupPage />} />
        {/* old address of the customizable list */}
        <Route path="/customize/choose-product" element={<LegacyChooseProduct />} />
        <Route path="/product/:id" element={<SingleProductPage />} />
        <Route path="/buy-now/:id" element={<BuyNowPage />} />
        <Route path="/favorites" element={<FavoritesPage />} />
        {/* old "All products" address → the ready-made categories */}
        <Route path="/products" element={<ToReadyMade />} />
        {/* the account needs a login: without one it showed an empty form (e.g. on www. or http://, which keep
            their own login) — now it opens the login page and comes back here */}
        <Route
          path="/account"
          element={
            <PrivateRoute>
              <Account />
            </PrivateRoute>
          }
        />
        <Route path="/cart" element={<CartPage />} />

        {/* Checkout flow — must be logged in */}
        <Route
          path="/checkout"
          element={
            <PrivateRoute>
              <CheckoutPage />
            </PrivateRoute>
          }
        />
        <Route
          path="/order-success/:id"
          element={
            <PrivateRoute>
              <OrderSuccessPage />
            </PrivateRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <PrivateRoute>
              <MyOrdersPage />
            </PrivateRoute>
          }
        />
        <Route
          path="/my-designs"
          element={
            <PrivateRoute>
              <MyDesignsPage />
            </PrivateRoute>
          }
        />
        {/* IDENTEE Wall (4 Dec 2026) — looking needs no login; My Wall does */}
        <Route path="/wall" element={<WallPage />} />
        <Route path="/wall/d/:id" element={<WallPostPage />} />
        <Route path="/wall/u/:id" element={<WallMakerPage />} />
        <Route path="/wall/b/:id" element={<WallBoardPage />} />
        <Route
          path="/wall/me"
          element={
            <PrivateRoute>
              <WallMePage />
            </PrivateRoute>
          }
        />
        {/* any other address: "page not found", with the menu and footer */}
        <Route path="*" element={<NotFound />} />
      </Route>
    </>
  );
}
