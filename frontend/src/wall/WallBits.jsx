// IDENTEE Wall (4 Dec 2026) — the small parts its pages share: icons, a maker's round picture, the pop-up sheet,
// "log in first", and the page shown while the Wall is closed.
/* eslint-disable react-refresh/only-export-components -- parts and their helpers, kept together */
import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { imageUrl } from "../utils/imageUrl";
import { useLockBodyScroll } from "../utils/lockScroll";
import { WALL } from "./wallHelpers";
import "./wall.css";

const svg = (children, fill = "none") => (
  <svg viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
export const Icons = {
  heart: (on) => svg(<path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2Z" />, on ? "currentColor" : "none"),
  pin: (on) => svg(<path d="M6 3.5h12v17l-6-4.2-6 4.2z" />, on ? "currentColor" : "none"),
  plus: svg(<path d="M12 5v14M5 12h14" />),
  search: svg(
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>,
  ),
  tee: svg(<path d="M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3a3 3 0 0 1-6 0Z" />),
  share: svg(<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6" />),
  flag: svg(<path d="M5 21V4h11l-1.5 4L16 12H5" />),
  back: svg(<path d="M15 5l-7 7 7 7" />),
  wall: svg(
    <>
      <rect x="3.5" y="3.5" width="7" height="9" rx="1.6" />
      <rect x="13.5" y="3.5" width="7" height="5" rx="1.6" />
      <rect x="3.5" y="15.5" width="7" height="5" rx="1.6" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="1.6" />
    </>,
  ),
};

/** A maker's round picture, or their first letter. */
export function Avatar({ by, size = 26 }) {
  return (
    <span className="wl-av" style={{ width: size, height: size, fontSize: Math.round(size * 0.46) }} aria-hidden="true">
      {by?.picture ? <img src={imageUrl(by.picture, 240)} alt="" loading="lazy" /> : (by?.name || "I").slice(0, 1).toUpperCase()}
    </span>
  );
}

/** The login of this browser (null when not logged in). */
export const loggedIn = () => {
  try {
    const u = JSON.parse(localStorage.getItem("userInfo") || "null");
    return u && u._id && u.token ? u : null;
  } catch {
    return null;
  }
};

/**
 * "Log in first": a function for a button's action — it runs the action when logged in, else sends the visitor to the
 * login page and back to this very page (with its search).
 */
export function useNeedLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  return (action) => {
    if (loggedIn()) return action();
    navigate("/login", { state: { from: location.pathname + location.search, why: "wall" } }); // (24 Dec 2026: why)
  };
}

/** A pop-up: in the middle on a laptop, from the bottom on a phone. Esc and a tap outside close it. */
export function Sheet({ title, onClose, wide = false, children }) {
  const box = useRef(null);
  // (14 Dec 2026) Callers pass a new onClose on every render, and this effect re-ran each time: focus jumped from the
  // "New board" box (or the files list) back to the pop-up after every save. The latest onClose is kept in a ref and
  // the pop-up takes focus once, when it opens. The page lock is now the shared counted one (utils/lockScroll), so a
  // pop-up over another pop-up no longer unfreezes the page early.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useLockBodyScroll(true);
  useEffect(() => {
    const key = (e) => e.key === "Escape" && closeRef.current?.();
    window.addEventListener("keydown", key);
    box.current?.focus();
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="wl-shade" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`wl-sheet${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
        <div className="wl-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="wl-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** While the Wall is closed (Admin → Settings): a plain "coming soon", with the ways to make a tee today. */
export function WallClosed() {
  return (
    <div className="wl">
      <div className="wl-wrap">
        <div className="wl-empty">
          <p className="wl-eyebrow">Coming soon</p>
          <h2>{WALL.name} is not open yet</h2>
          <p>Soon you can post your own designs here, and browse, save and print what others made.</p>
          <Link className="wl-btn gold" to="/customizable">
            Create your IDENTEE
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Shown to the team while the Wall is closed to customers. */
export const TeamNote = () => <p className="wl-note">Only the team sees {WALL.name} right now. Customers get “coming soon” until it is opened in Admin → Settings → Store Branding.</p>;
