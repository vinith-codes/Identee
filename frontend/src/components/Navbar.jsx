// components/Navbar.jsx
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Link, NavLink } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import logo from "../assets/identee-logo.png"; // adjust path
import { useBrandLogo } from "../utils/brandLogo";
import { THEME } from "../theme/theme";
import { getActiveOffer } from "../redux/slices/bannerSlice";
import { fetchFavorites, fetchCart } from "../redux/slices/cartWishlistSlice";
import { fetchPublicSettings } from "../redux/slices/publicSettingsSlice";
import shopService from "../services/shopService";
import { collectionInfo, collectionLink } from "../utils/shopRules";
import { SHOPS } from "../utils/shopNames";
import { useWallOpen } from "../utils/wallOpen";
import OfferStrip from "./OfferStrip";
import NotifyStrip from "./NotifyStrip";
import TestModeBand from "./TestModeBand";
import { imageUrl } from "../utils/imageUrl";
import { whatsappLink } from "../utils/mobileNumber";
import { useBackClose } from "../utils/backClose";
import { signOutOfShop } from "../utils/signOut";
import { useStillPage } from "../utils/lockScroll";


const slugify = (s) => s.toLowerCase().replace(/\s+/g, "-");

// a small "Soon" tag after a menu link that isn't open yet
const SoonTag = () => (
  <span style={{ marginLeft: 6, padding: "2px 6px", borderRadius: 999, background: "#15130F", color: "#F0D585", fontSize: 9, fontWeight: 800, letterSpacing: "0.1em", verticalAlign: "2px" }}>
    SOON
  </span>
);

// ─── Static navigation links (the three ways to shop are added below) ─────
const STATIC_NAV_LINKS = [
  { to: "/", label: "Home" },
  { to: "/about-us", label: "About Us" },
  { to: "/contact-us", label: "Contact Us" },
];

// ── helpers ──────────────────────────────────────────────────────
const getUserInfo = () => {
  try {
    const raw = localStorage.getItem("userInfo");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed._id && parsed.token) return parsed;
    return null;
  } catch {
    return null;
  }
};

const getInitial = (user) => {
  if (!user) return "?";
  if (user.name) return user.name.charAt(0).toUpperCase();
  if (user.email) return user.email.charAt(0).toUpperCase();
  return "?";
};

const ChatLink = ({ number, ...rest }) => {
  const wa = whatsappLink(number);
  return wa ? <a href={wa} target="_blank" rel="noreferrer" {...rest} /> : <Link to="/contact-us" {...rest} />;
};

// ── Main Navbar ──────────────────────────────────────────────────
export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  useBackClose(mobileOpen, () => setMobileOpen(false)); // on a phone, Back folds the menu (16 Nov 2026)
  // (29 Dec 2026, the owner) a swipe in the open menu moved the page behind it. The menu now fills the screen below the
  // bar and scrolls by itself; the page behind stays still.
  const headerRef = useRef(null);
  const menuRef = useRef(null);
  const [menuTop, setMenuTop] = useState(0);
  useStillPage(mobileOpen, menuRef);
  useLayoutEffect(() => {
    if (!mobileOpen) return undefined;
    const place = () => setMenuTop(Math.max(0, Math.round(headerRef.current?.getBoundingClientRect().bottom || 0)));
    place();
    const wide = window.matchMedia("(min-width: 901px)"); // turned to a wide screen: the menu isn't shown there
    const close = () => setMobileOpen(false);
    const onWide = (e) => e.matches && close();
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("resize", place);
    window.addEventListener("keydown", onKey);
    wide.addEventListener?.("change", onWide);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener?.("change", onWide);
    };
  }, [mobileOpen]);
  // phones: "Sign out" is in the bar, one tap from the menu button, and it clears an unsaved design: it asks first
  const [askOut, setAskOut] = useState(false);
  const outRef = useRef(null);
  useEffect(() => {
    if (!askOut) return undefined;
    const away = (e) => !outRef.current?.contains(e.target) && setAskOut(false);
    const onKey = (e) => e.key === "Escape" && setAskOut(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", onKey);
    };
  }, [askOut]);
  const [mobileProductsOpen, setMobileProductsOpen] = useState(false);
  const [mobileItemOpen, setMobileItemOpen] = useState(null); // which sub-item's subcategories are expanded (mobile)
  const [user, setUser] = useState(getUserInfo());
  const dispatch = useDispatch();
  const { activeOffer } = useSelector((s) => s.banner);
  const { favorites, cartItems } = useSelector((s) => s.cartWishlist);
  const wishlistCount = favorites.length;
  const cartCount = cartItems.length;
  const { values: publicSettings, isLoaded: settingsLoaded } = useSelector(
    (s) => s.publicSettings,
  );
  const brandLogo = useBrandLogo(logo); // Admin → Settings → General, else the built-in file

  useEffect(() => {
    const handleStorage = () => setUser(getUserInfo());
    window.addEventListener("storage", handleStorage);
    setUser(getUserInfo());
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    dispatch(getActiveOffer());
  }, [dispatch]);

  useEffect(() => {
    if (user?.token) {
      dispatch(fetchFavorites(user.token));
      dispatch(fetchCart(user.token));
    }
  }, [dispatch, user]);

  useEffect(() => {
    if (!settingsLoaded) dispatch(fetchPublicSettings());
  }, [dispatch, settingsLoaded]);

  const shopOpen = publicSettings["general.shopOpen"] === true; // "Shop your IDENTEE" open, else Coming soon
  const wallOpen = useWallOpen().open; // IDENTEE Wall: open to customers, or this is the team looking before it opens
  // Phone comes from Admin → Settings → General; hidden until it loads.
  const displayPhone = publicSettings["general.phoneNumber"];
  const phoneDigits = String(displayPhone || "").replace(/\D/g, "");
  const phoneHref = `tel:+${phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits}`;

  // ── Shop your IDENTEE's collections (SCENE Movie Products…, 30 Oct 2026 — no Men / Women split): each is a link
  // in the dropdown and its styles (Oversized, Round Neck) show in the hover flyout.
  const [collections, setCollections] = useState([]);
  useEffect(() => {
    if (!shopOpen) return undefined;
    let alive = true;
    shopService
      .listProducts({ limit: 1 })
      .then((d) => alive && setCollections(d.facets?.collections || []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [shopOpen]);
  const productCategoryItems = useMemo(
    () =>
      collections.map((c) => ({
        label: collectionInfo(c.key, c.name).name,
        to: collectionLink(c.key),
        subcategories: c.styles || [],
      })),
    [collections],
  );

  // Home · Create your IDENTEE · Shop your IDENTEE (category dropdown) · Team / group · About · Contact —
  // the same three ways to shop as the home page (utils/shopNames.js).
  const NAV_LINKS = useMemo(() => {
    const links = [STATIC_NAV_LINKS[0]]; // Home
    links.push({ to: SHOPS.create.to, label: SHOPS.create.name });
    // closed (Admin → Settings → General): a "Soon" tag and no category dropdown; the page says Coming soon
    links.push({
      to: SHOPS.shop.to,
      label: SHOPS.shop.name,
      soon: !shopOpen,
      subLinks:
        shopOpen && productCategoryItems.length > 0
          ? [
              {
                category: "Collections",
                items: [
                  ...productCategoryItems,
                  { label: `All of ${SHOPS.shop.name}`, to: SHOPS.shop.to, subcategories: [] },
                ],
              },
            ]
          : [],
    });
    links.push({ to: SHOPS.team.to, label: "Team / group IDENTEE" });
    // IDENTEE Wall (4 Dec 2026): shown once it is open (Admin → Settings) — and to the team before that
    if (wallOpen) links.push({ to: "/wall", label: "IDENTEE Wall" });
    links.push(STATIC_NAV_LINKS[1], STATIC_NAV_LINKS[2]); // About / Contact
    return links;
  }, [productCategoryItems, shopOpen, wallOpen]);

  const handleLogout = () => {
    // (14 Dec 2026) the login, design room, chats and checkout's remembered address all go, and the page loads afresh:
    // the app's own memory used to keep the old login until a reload (utils/signOut.js)
    signOutOfShop("/");
  };

  const initial = getInitial(user);

  return (
    <>
      {/* ─── "We're under development · Notify me" (Admin → Settings → General; the list: Customers → Notify me list) ─── */}
      {/* ─── the yellow "Test mode" band: a team account trying the shop (Admin → Design Studio → Test as a customer) ─── */}
      <TestModeBand user={user} />
      <NotifyStrip user={user} />

      {/* ─── Offer strip: the live coupon + free shipping, and the Offer banner text (/admin/offer-banner) ─── */}
      <OfferStrip adminText={activeOffer?.offerText} />

      <header
        ref={headerRef}
        style={{
          position: "sticky",
          top: 0,
          zIndex: 100,
          background: THEME.bg,
          fontFamily: THEME.fontBody,
        }}
      >
        {/* ─── Row 1: phone/chat — logo — search/shop/cart/signin ─── */}
        <div
          className="navbar-row1"
          style={{
            maxWidth: 1440,
            margin: "0 auto",
            padding: "14px 32px",
            display: "grid",
            gridTemplateColumns: "1fr auto 1fr",
            alignItems: "center",
            gap: 16,
          }}
        >
          {/* Left: phone + chat */}
          <div
            className="navbar-left"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              justifySelf: "start",
              color: THEME.ink,
              fontSize: 15,
              fontWeight: 600,
            }}
          >
            {displayPhone && (
              <>
                <a
                  href={phoneHref}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: THEME.ink,
                    textDecoration: "none",
                  }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    width={18}
                    height={18}
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.362 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.338 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                  {displayPhone}
                </a>
                <span style={{ color: THEME.border }}>|</span>
              </>
            )}
            {/* (30 Dec 2026) it went to /chat, a page that doesn't exist: now WhatsApp, or the Contact page without a number */}
            <ChatLink
              number={publicSettings["general.whatsappNumber"] || displayPhone}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: THEME.ink,
                textDecoration: "none",
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                width={18}
                height={18}
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
              CHAT WITH US
            </ChatLink>
          </div>

          {/* Centre: Logo */}
          <Link
            to="/"
            onClick={() => setMobileOpen(false)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gridColumn: "2",
            }}
          >
            {/* (space kept while the settings load, so the bar doesn't jump) */}
            {brandLogo ? (
              <img
                className="navbar-logo"
                src={brandLogo}
                alt="IDENTEE"
                style={{ height: 100, width: 150, objectFit: "contain" }}
              />
            ) : (
              <span className="navbar-logo" style={{ display: "block", height: 100, width: 150 }} />
            )}
          </Link>

          {/* Right: search, shop link, cart, sign in */}
          <div
            className="navbar-right"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 26,
              justifySelf: "end",
              fontSize: 15,
              fontWeight: 600,
              color: THEME.ink,
            }}
          >
            {/* (14 Dec 2026) The search icon used to be a button that did nothing. It now opens Shop your IDENTEE's
                "Tell us what you're looking for" box (ShopAsk), and shows only while that shop is open. */}
            {shopOpen && (
            <Link
              to={`${SHOPS.shop.to}#ask`}
              aria-label="Search"
              data-tooltip="Search"
              className="navbar-icon"
              onClick={() => setMobileOpen(false)}
              style={{
                cursor: "pointer",
                color: THEME.ink,
                padding: 0,
                display: "flex",
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                width={20}
                height={20}
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="17" y1="17" x2="23" y2="23" />
              </svg>
            </Link>
            )}

            {/* Account icon */}
            <Link
              to={user ? "/account" : "/login"}
              onClick={() => setMobileOpen(false)}
              aria-label="Account"
              data-tooltip={user ? "Account" : "Sign In"}
              className={`navbar-icon${user ? "" : " navbar-guest-account"}`}
              style={{ color: THEME.ink, display: "flex" }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                width={20}
                height={20}
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </Link>

            {/* My designs — only when logged in */}
            {user && (
              <Link
                to="/my-designs"
                aria-label="My designs"
                data-tooltip="My designs"
                className="navbar-icon navbar-in-menu"
                style={{ color: THEME.ink, display: "flex" }}
              >
                <svg viewBox="0 0 24 24" fill="none" width={20} height={20} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3c-.5 1.5-2.2 2.5-4 2.5S8.5 4.5 8 3Z" />
                </svg>
              </Link>
            )}

            {/* Orders icon — only when logged in */}
            {user && (
              <Link
                to="/orders"
                aria-label="My Orders"
                data-tooltip="My Orders"
                className="navbar-icon navbar-in-menu"
                style={{
                  color: THEME.ink,
                  display: "flex",
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  width={20}
                  height={20}
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M21 8L12 3 3 8v8l9 5 9-5V8z" />
                  <path d="M3 8l9 5 9-5" strokeLinejoin="round" />
                  <path d="M12 13v8" />
                </svg>
              </Link>
            )}

            {/* Wishlist icon */}
            <Link
              to="/favorites"
              onClick={() => setMobileOpen(false)}
              aria-label="Wishlist"
              data-tooltip="Wishlist"
              className="navbar-icon"
              style={{
                position: "relative",
                color: THEME.ink,
                display: "flex",
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                width={20}
                height={20}
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" />
              </svg>
              {wishlistCount > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: -4,
                    right: -4,
                    background: "#F4511E",
                    width: 9,
                    height: 9,
                    borderRadius: "50%",
                    border: `1.5px solid ${THEME.bg}`,
                  }}
                />
              )}
            </Link>

            <Link
              to="/cart"
              aria-label="Cart"
              data-tooltip="Cart"
              className="navbar-icon navbar-in-menu"
              style={{
                position: "relative",
                color: THEME.ink,
                display: "flex",
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                width={20}
                height={20}
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                <path d="M3 6h18" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
              {cartCount > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: -8,
                    right: -8,
                    background: THEME.goldBright,
                    color: THEME.ink,
                    fontSize: 10,
                    fontWeight: 700,
                    width: 16,
                    height: 16,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {cartCount}
                </span>
              )}
            </Link>

            {user ? (
              <div
                className="navbar-auth-block"
                style={{ display: "flex", alignItems: "center", gap: 10 }}
              >
                <div
                  className="avatar-initial"
                  style={{
                    width: 32,
                    height: 32,
                    fontSize: 14,
                    overflow: "hidden",
                  }}
                >
                  {user?.profilePicture ? (
                    <img
                      src={imageUrl(user.profilePicture)}
                      alt="avatar"
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                      }}
                    />
                  ) : (
                    initial
                  )}
                </div>
                <button
                  onClick={handleLogout}
                  style={{
                    background: "none",
                    border: "none",
                    color: THEME.ink,
                    fontSize: 15,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  LOGOUT
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="navbar-auth-block"
                style={{
                  color: THEME.ink,
                  textDecoration: "none",
                  letterSpacing: "0.04em",
                }}
              >
                SIGN IN
              </Link>
            )}

            {/* Phones and tablets: Sign in / Sign out in the bar itself, not only in the menu (29 Dec 2026, the owner) */}
            {user ? (
              <div className="navbar-phone-auth" ref={outRef}>
                <button type="button" className="navbar-pill" aria-expanded={askOut} aria-haspopup="dialog" onClick={() => setAskOut((v) => !v)}>
                  Sign out
                </button>
                {askOut && (
                  <div role="dialog" aria-label="Sign out?" className="navbar-ask">
                    <strong>Sign out of IDENTEE?</strong>
                    <p>A design you haven’t saved will be cleared from this device.</p>
                    <div>
                      <button type="button" onClick={() => setAskOut(false)}>Stay</button>
                      <button type="button" className="yes" onClick={handleLogout}>Sign out</button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" onClick={() => setMobileOpen(false)} className="navbar-phone-auth navbar-pill solid">
                Sign in
              </Link>
            )}

            {/* Mobile hamburger */}
            <button
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              className="navbar-burger"
              style={{
                display: "none",
                background: "none",
                border: "none",
                color: THEME.ink,
                cursor: "pointer",
              }}
              aria-label="Menu"
            >
              <svg
                viewBox="0 0 20 20"
                fill="currentColor"
                width={24}
                height={24}
              >
                {mobileOpen ? (
                  <path
                    fillRule="evenodd"
                    d="M5.293 5.293a1 1 0 011.414 0L10 8.586l3.293-3.293a1 1 0 111.414 1.414L11.414 10l3.293 3.293a1 1 0 01-1.414 1.414L10 11.414l-3.293 3.293a1 1 0 01-1.414-1.414L8.586 10 5.293 6.707a1 1 0 010-1.414z"
                    clipRule="evenodd"
                  />
                ) : (
                  <path
                    fillRule="evenodd"
                    d="M3 5a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM3 10a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM3 15a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z"
                    clipRule="evenodd"
                  />
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* ─── Row 2: nav links, centered (Products has mega dropdown) ─── */}
        <nav
          className="nav-desktop"
          style={{
            borderTop: `1px solid ${THEME.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 40,
            padding: "12px 32px",
            maxWidth: 1440,
            margin: "0 auto",
          }}
        >
          {NAV_LINKS.map((link) => {
            if (link.subLinks) {
              return (
                <div key={link.to} className="nav-dropdown-wrapper">
                  <NavLink
                    to={link.to}
                    className={({ isActive }) =>
                      `nav-link ${isActive ? "active" : ""}`
                    }
                  >
                    {link.label}{link.soon && <SoonTag />}
                  </NavLink>
                  {link.subLinks.length > 0 && (
                    <div className="mega-dropdown">
                      <div className="mega-grid mega-grid-single">
                        {link.subLinks.map((group) => (
                          <div key={group.category} className="mega-group">
                            <div className="mega-category">
                              {group.category}
                            </div>
                            {group.items.map((item) => (
                              <div
                                key={item.to}
                                className="mega-subitem-wrapper"
                              >
                                <NavLink to={item.to} className="dropdown-item">
                                  {item.label}
                                  {item.subcategories.length > 0 && (
                                    <span className="chev">›</span>
                                  )}
                                </NavLink>
                                {item.subcategories.length > 0 && (
                                  <div className="size-flyout">
                                    <div className="size-flyout-title">
                                      Subcategories
                                    </div>
                                    <div className="size-grid">
                                      {item.subcategories.map((sub) => (
                                        <NavLink
                                          key={sub}
                                          to={`${item.to}?style=${encodeURIComponent(sub)}`}
                                          className="size-chip"
                                        >
                                          {sub}
                                        </NavLink>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            }
            return (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
              >
                {link.label}{link.soon && <SoonTag />}
              </NavLink>
            );
          })}
        </nav>

        {/* ─── Mobile dropdown ─── */}
        {mobileOpen && (
          <div
            className="nav-mobile-menu"
            ref={menuRef}
            style={{
              position: "fixed",
              top: menuTop,
              left: 0,
              right: 0,
              bottom: 0,
              overflowY: "auto",
              overscrollBehavior: "contain",
              WebkitOverflowScrolling: "touch",
              borderTop: `1px solid ${THEME.border}`,
              padding: "12px 32px 20px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              background: THEME.bg,
            }}
          >
            {NAV_LINKS.map((link) => {
              // (14 Dec 2026) An empty list ([] while the shop is closed or has no collections) used to count too, so
              // on phones "Shop your IDENTEE" was only a +/- button saying "No categories yet." and never opened the
              // shop (or its Coming soon page). With no collections it is now a plain link.
              if (link.subLinks?.length > 0) {
                return (
                  <div key={link.to}>
                    <button
                      onClick={() => setMobileProductsOpen((v) => !v)}
                      style={{
                        display: "flex",
                        width: "100%",
                        justifyContent: "space-between",
                        alignItems: "center",
                        background: "none",
                        border: "none",
                        padding: "14px 0",
                        borderBottom: `1px solid ${THEME.border}`,
                        fontSize: 17,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        color: THEME.ink,
                        cursor: "pointer",
                      }}
                    >
                      {link.label}{link.soon && <SoonTag />}
                      <span>{mobileProductsOpen ? "−" : "+"}</span>
                    </button>

                    {mobileProductsOpen && (
                      <div style={{ paddingLeft: 12, marginBottom: 8 }}>
                        {link.subLinks.map((group) => (
                          <div
                            key={group.category}
                            style={{ marginBottom: 10 }}
                          >
                            <div
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                letterSpacing: "0.08em",
                                color: THEME.muted,
                                textTransform: "uppercase",
                                padding: "10px 0 4px 0",
                              }}
                            >
                              {group.category}
                            </div>
                            {group.items.map((item) => {
                              const key = `${group.category}-${item.label}`;
                              const isOpen = mobileItemOpen === key;
                              return (
                                <div key={item.to}>
                                  <button
                                    onClick={() =>
                                      setMobileItemOpen(isOpen ? null : key)
                                    }
                                    style={{
                                      display: "flex",
                                      width: "100%",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      background: "none",
                                      border: "none",
                                      padding: "8px 0",
                                      fontSize: 15,
                                      fontWeight: 500,
                                      color: THEME.ink,
                                      borderBottom: `1px solid ${THEME.border}`,
                                      cursor: "pointer",
                                    }}
                                  >
                                    <Link
                                      to={item.to}
                                      onClick={(e) => {
                                        // let the label itself navigate; only the
                                        // caret toggles the subcategory list
                                        if (item.subcategories.length === 0) {
                                          setMobileOpen(false);
                                        } else {
                                          e.preventDefault();
                                          setMobileItemOpen(
                                            isOpen ? null : key,
                                          );
                                        }
                                      }}
                                      style={{
                                        color: THEME.ink,
                                        textDecoration: "none",
                                      }}
                                    >
                                      {item.label}
                                    </Link>
                                    {item.subcategories.length > 0 && (
                                      <span>{isOpen ? "−" : "+"}</span>
                                    )}
                                  </button>
                                  {isOpen && item.subcategories.length > 0 && (
                                    <div
                                      style={{
                                        display: "flex",
                                        flexWrap: "wrap",
                                        gap: 6,
                                        padding: "8px 0 10px",
                                      }}
                                    >
                                      {item.subcategories.map((sub) => (
                                        <Link
                                          key={sub}
                                          to={`${item.to}?style=${encodeURIComponent(sub)}`}
                                          onClick={() => {
                                            setMobileOpen(false);
                                            setMobileItemOpen(null);
                                            setMobileProductsOpen(false);
                                          }}
                                          style={{
                                            border: `1px solid ${THEME.border}`,
                                            borderRadius: 6,
                                            padding: "5px 10px",
                                            fontSize: 13,
                                            fontWeight: 600,
                                            color: THEME.ink,
                                            textDecoration: "none",
                                          }}
                                        >
                                          {sub}
                                        </Link>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <NavLink
                  key={link.to}
                  to={link.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                  style={{
                    display: "block",
                    padding: "14px 0",
                    borderBottom: `1px solid ${THEME.border}`,
                    fontSize: 17,
                  }}
                >
                  {link.label}{link.soon && <SoonTag />}
                </NavLink>
              );
            })}

            <Link
              to="/cart"
              onClick={() => setMobileOpen(false)}
              style={{ display: "block", padding: "14px 0", borderBottom: `1px solid ${THEME.border}`, fontSize: 17, fontWeight: 600, color: THEME.ink, textDecoration: "none" }}
            >
              Cart{cartCount > 0 ? ` (${cartCount})` : ""}
            </Link>

            {/* My designs — mobile menu (only when logged in) */}
            {user && (
              <Link
                to="/my-designs"
                onClick={() => setMobileOpen(false)}
                style={{
                  display: "block",
                  padding: "14px 0",
                  borderBottom: `1px solid ${THEME.border}`,
                  fontSize: 17,
                  fontWeight: 600,
                  color: THEME.ink,
                  textDecoration: "none",
                }}
              >
                My designs
              </Link>
            )}

            {/* My Orders — mobile menu (only when logged in) */}
            {user && (
              <Link
                to="/orders"
                onClick={() => setMobileOpen(false)}
                style={{
                  display: "block",
                  padding: "14px 0",
                  borderBottom: `1px solid ${THEME.border}`,
                  fontSize: 17,
                  fontWeight: 600,
                  color: THEME.ink,
                  textDecoration: "none",
                }}
              >
                My Orders
              </Link>
            )}

            {!user ? (
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                style={{
                  padding: "14px 0",
                  color: THEME.ink,
                  fontSize: 17,
                  fontWeight: 600,
                  textDecoration: "none",
                }}
              >
                Sign in
              </Link>
            ) : (
              <button
                // (14 Dec 2026) the menu is NOT closed first: closing it steps the browser history back (the Back-button
                // rule), and that step cancelled sign-out's page load. The fresh page has no menu open anyway.
                onClick={handleLogout}
                style={{
                  background: "none",
                  border: "none",
                  color: THEME.ink,
                  padding: "14px 0",
                  textAlign: "left",
                  fontSize: 17,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Sign out
              </button>
            )}
          </div>
        )}
      </header>

      <style>{`
       .nav-link {
  text-decoration: none;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: ${THEME.ink};
  padding: 4px 0;
}
        .nav-link:hover { color: ${THEME.goldDeep}; }
        .nav-link.active { color: ${THEME.goldDeep}; }

        .avatar-initial {
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          text-transform: uppercase;
          background: linear-gradient(135deg, ${THEME.gold}, ${THEME.goldBright});
          color: ${THEME.ink};
          flex-shrink: 0;
          user-select: none;
        }

        .navbar-phone-auth { display: none; position: relative; }
        .navbar-pill { align-items: center; justify-content: center; min-height: 36px; padding: 0 13px; border-radius: 999px; border: 1.5px solid ${THEME.ink};
          background: transparent; color: ${THEME.ink}; font: 700 13px/1 ${THEME.fontBody}; white-space: nowrap; text-decoration: none; cursor: pointer; }
        .navbar-pill.solid { background: ${THEME.ink}; color: #fff; }
        /* a thumb-sized (44 px) tap area round the pill */
        .navbar-pill { position: relative; }
        .navbar-pill::after { content: ""; position: absolute; inset: -5px 0; }
        .navbar-ask { position: absolute; top: calc(100% + 12px); right: -44px; z-index: 230; width: min(280px, calc(100vw - 24px)); padding: 16px; border-radius: 14px;
          background: #fff; border: 1px solid ${THEME.border}; box-shadow: 0 16px 40px rgba(0,0,0,.18); color: ${THEME.ink}; font: 400 14px/1.5 ${THEME.fontBody}; }
        .navbar-ask strong { font-size: 16px; }
        .navbar-ask p { margin: 6px 0 14px; color: #5B564C; }
        .navbar-ask div { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .navbar-ask button { min-height: 44px; border-radius: 10px; border: 1.5px solid ${THEME.border}; background: #fff; color: ${THEME.ink}; font: 700 14px/1 ${THEME.fontBody}; cursor: pointer; }
        .navbar-ask button.yes { background: ${THEME.ink}; border-color: ${THEME.ink}; color: #fff; }

        /* ── Icon hover tooltips ── */
        .navbar-icon {
          position: relative;
        }
        .navbar-icon::after {
          content: attr(data-tooltip);
          position: absolute;
          top: calc(100% + 10px);
          left: 50%;
          transform: translateX(-50%) translateY(4px);
          background: ${THEME.ink};
          color: #FFFFFF;
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.03em;
          text-transform: uppercase;
          white-space: nowrap;
          padding: 5px 10px;
          border-radius: 6px;
          opacity: 0;
          visibility: hidden;
          pointer-events: none;
          transition: opacity 0.15s ease, transform 0.15s ease, visibility 0.15s;
          z-index: 220;
        }
        .navbar-icon::before {
          content: "";
          position: absolute;
          top: calc(100% + 5px);
          left: 50%;
          transform: translateX(-50%);
          border: 5px solid transparent;
          border-bottom-color: ${THEME.ink};
          opacity: 0;
          visibility: hidden;
          pointer-events: none;
          transition: opacity 0.15s ease, visibility 0.15s;
          z-index: 220;
        }
        .navbar-icon:hover::after,
        .navbar-icon:hover::before {
          opacity: 1;
          visibility: visible;
        }
        .navbar-icon:hover::after {
          transform: translateX(-50%) translateY(0);
        }

        /* ── Mega dropdown ── */
        .nav-dropdown-wrapper { position: relative; }
        .mega-dropdown {
          position: absolute;
          top: calc(100% + 6px);
          left: 50%;
          transform: translateX(-50%) translateY(6px);
          background: ${THEME.bg};
          border-radius: 14px;
          box-shadow: 0 16px 48px rgba(0,0,0,0.14);
          border: 1px solid ${THEME.border};
          padding: 22px 28px;
          min-width: 420px;
          max-width: 480px;
          opacity: 0;
          visibility: hidden;
          pointer-events: none;
          transition: opacity 0.2s ease, transform 0.2s ease, visibility 0.2s;
          z-index: 200;
        }
        .nav-dropdown-wrapper:hover .mega-dropdown {
          opacity: 1;
          visibility: visible;
          transform: translateX(-50%) translateY(0);
          pointer-events: auto;
        }
        .mega-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px 24px;
        }
        .mega-grid-single {
          grid-template-columns: 1fr;
        }
        .mega-group { display: flex; flex-direction: column; }
        .mega-category {
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: ${THEME.muted};
          padding-bottom: 6px;
          border-bottom: 1px solid ${THEME.border};
          margin-bottom: 8px;
        }

        /* ── Sub-item (dynamic category) with subcategory flyout ── */
        .mega-subitem-wrapper { position: relative; }
        .dropdown-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 6px 0;
          font-size: 15px;
          font-weight: 500;
          color: ${THEME.ink};
          text-decoration: none;
          transition: color 0.15s, padding-left 0.15s;
        }
        .dropdown-item:hover {
          color: ${THEME.goldDeep};
          padding-left: 4px;
        }
        .dropdown-item .chev {
          font-size: 13px;
          opacity: 0.5;
        }

        .size-flyout {
          position: absolute;
          top: -10px;
          left: 100%;
          margin-left: 10px;
          background: ${THEME.bg};
          border: 1px solid ${THEME.border};
          border-radius: 12px;
          box-shadow: 0 12px 36px rgba(0,0,0,0.14);
          padding: 14px 16px;
          width: 220px;
          opacity: 0;
          visibility: hidden;
          pointer-events: none;
          transform: translateX(-6px);
          transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s;
          z-index: 210;
        }
        .mega-subitem-wrapper:hover .size-flyout {
          opacity: 1;
          visibility: visible;
          pointer-events: auto;
          transform: translateX(0);
        }
        .size-flyout-title {
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: ${THEME.muted};
          margin-bottom: 8px;
        }
        .size-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .size-chip {
          border: 1px solid ${THEME.border};
          border-radius: 6px;
          padding: 5px 9px;
          font-size: 13px;
          font-weight: 600;
          color: ${THEME.ink};
          text-decoration: none;
          transition: background 0.15s, color 0.15s, border-color 0.15s;
        }
        .size-chip:hover {
          background: ${THEME.ink};
          color: #FFFFFF;
          border-color: ${THEME.ink};
        }

              /* ==================== TABLET/MOBILE (≤900px) ==================== */
        @media (max-width: 900px) {
          .nav-desktop { display: none !important; }
          .navbar-burger { display: flex !important; }
          .navbar-left { display: none !important; }

          .navbar-row1 {
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
            padding: 12px 20px !important;
            gap: 12px !important;
          }
                  .navbar-logo { height: 56px !important; width: auto !important; }
          .navbar-right { gap: 16px !important; font-size: 13px !important; }
          .navbar-auth-block, .navbar-guest-account { display: none !important; }
          .navbar-phone-auth { display: flex; margin: 0 4px; }
        }
        /* phones: the cart is in the bar at the bottom; it, My designs and My orders are in the menu too. That leaves the
           room for Sign in / Sign out. */
        @media (max-width: 760px) {
          .navbar-in-menu { display: none !important; }
        }

        @media (min-width: 901px) {
          .nav-mobile-menu { display: none !important; }
          .navbar-burger { display: none !important; }
        }

        /* ==================== MOBILE (≤600px) ==================== */
        @media (max-width: 600px) {
          .navbar-row1 { padding: 10px 14px !important; gap: 8px !important; }
          .navbar-logo { height: 44px !important; }
          .navbar-right { gap: 12px !important; font-size: 12px !important; }
          .nav-mobile-menu { padding: 12px 18px 20px !important; }
        }

        /* phones and tablets: every icon gets a thumb-sized (42 × 42) tap area, the look stays the same */
        @media (max-width: 900px) {
          .navbar-right { gap: 2px !important; }
          .navbar-icon, .navbar-burger { min-width: 42px; min-height: 42px; align-items: center; justify-content: center; }
          .navbar-icon svg { width: 22px !important; height: 22px !important; }
        }
        @media (max-width: 600px) {
          .navbar-logo { height: 56px !important; }
        }
        /* touch screens: no hover tooltips (a tap would leave one stuck on screen) */
        @media (hover: none) {
          .navbar-icon::after, .navbar-icon::before { display: none !important; }
        }

        /* ==================== SMALL MOBILE (≤380px) ==================== */
        @media (max-width: 380px) {
          .navbar-right { gap: 0 !important; }
          .navbar-icon svg { width: 20px !important; height: 20px !important; }
          .navbar-logo { height: 54px !important; }
        }

        /* (14 Dec 2026, phone check) Signed in, the logo and the 7 icons were 9 px wider than a 375 px phone (24 px on a
           360 px one), so every page could be pushed sideways a little. Up to 400 px: a little less padding, icons 38 px
           wide (still 42 px tall), and the logo may shrink if it is ever wider than the room left — the bar always fits. */
        @media (max-width: 400px) {
          .navbar-row1 { padding: 10px 10px !important; gap: 6px !important; }
          .navbar-row1 > a { min-width: 0; flex: 0 1 auto; }
          .navbar-logo { max-width: 100%; }
          .navbar-right { flex-shrink: 0; }
          .navbar-icon, .navbar-burger { min-width: 38px !important; }
        }
      `}</style>
    </>
  );
}
