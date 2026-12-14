// components/shop/theme/ThemeParts.jsx — a collection's theme on the shop's pages (1 Dec 2026)
//
// ThemedCollection: the collection page in its theme — the admin's sections in the admin's order around the shop's
// own tee grid (filters, cards, cart, prices are unchanged). ThemedCollectionCard: its card on the Shop home.
// ThemeTeeStrip: a strip in the theme at the top of a tee's page. Everything is drawn from the theme's data only.
import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { imageUrl } from "../../../utils/imageUrl";
import { bannerOf, daysLeft, themeVars } from "../../../utils/themeLook";
import reviewServices from "../../../services/reviewServices";
import { SHOPS } from "../../../utils/shopNames";
import { starCount } from "../../../utils/fc2bLow";
import { THEME_CSS } from "./themeCss";

export function ThemeCss() {
  return <style>{THEME_CSS}</style>;
}

export function ThemePattern({ pattern, palette }) {
  const id = useId().replace(/:/g, "");
  const a = palette.accent;
  const b = palette.accent2;
  const box = (inner, w, h) => (
    <svg className="th-pattern" preserveAspectRatio="xMidYMid slice" viewBox="0 0 400 220" aria-hidden="true">
      <defs>
        <pattern id={id} width={w} height={h} patternUnits="userSpaceOnUse">
          {inner}
        </pattern>
      </defs>
      <rect width="400" height="220" fill={`url(#${id})`} />
    </svg>
  );
  if (pattern === "temple-arch")
    return box(
      <>
        <path d="M4 56V26a16 16 0 0 1 32 0v30" fill="none" stroke={a} strokeOpacity=".25" />
        <circle cx="20" cy="8" r="1.6" fill={b} fillOpacity=".4" />
      </>,
      40,
      56,
    );
  if (pattern === "kolam-dots")
    return box(
      <>
        <circle cx="10" cy="10" r="1.4" fill={b} fillOpacity=".45" />
        <path d="M10 3a7 7 0 0 1 7 7a7 7 0 0 1-7 7a7 7 0 0 1-7-7a7 7 0 0 1 7-7" fill="none" stroke={a} strokeOpacity=".22" />
      </>,
      20,
      20,
    );
  if (pattern === "stars") return box(<path d="M10 4l1.2 3.4 3.6.1-2.9 2.2 1 3.5L10 11.2 7.1 13.2l1-3.5L5.2 7.5l3.6-.1z" fill={b} fillOpacity=".3" />, 34, 30);
  if (pattern === "halftone") return box(<circle cx="4" cy="4" r="1.6" fill={a} fillOpacity=".25" />, 9, 9);
  if (pattern === "palm-lines") return box(<path d="M0 30q15-10 30 0t30 0" fill="none" stroke={a} strokeOpacity=".22" />, 60, 22);
  if (pattern === "sun-rays")
    return (
      <svg className="th-pattern" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <g stroke={a} strokeOpacity=".18">
          {Array.from({ length: 24 }, (_, i) => {
            const r = (i / 24) * Math.PI;
            return <line key={i} x1="200" y1="230" x2={200 + Math.cos(r) * 420} y2={230 - Math.sin(r) * 420} />;
          })}
        </g>
      </svg>
    );
  if (pattern === "neon-grid")
    return (
      <svg className="th-pattern" preserveAspectRatio="none" viewBox="0 0 400 220" aria-hidden="true">
        <g stroke={a} strokeOpacity=".3" strokeWidth=".8" fill="none">
          {Array.from({ length: 13 }, (_, i) => (
            <line key={i} x1={200 + (i - 6) * 12} y1="140" x2={200 + (i - 6) * 90} y2="220" />
          ))}
          {[144, 152, 164, 180, 200].map((y) => (
            <line key={y} x1="0" y1={y} x2="400" y2={y} />
          ))}
        </g>
      </svg>
    );
  return null;
}

export function ThemeEffect({ effect }) {
  if (effect !== "sparkles" && effect !== "lamps") return null;
  return (
    <div className={`th-fx ${effect}`} aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <i key={i} style={{ left: `${(i * 53) % 100}%`, animationDuration: `${7 + (i % 5) * 1.6}s`, animationDelay: `${-(i * 1.3)}s` }} />
      ))}
    </div>
  );
}

function Hero({ theme }) {
  const url = bannerOf(theme);
  const w = theme.words;
  const b = theme.banner;
  const toTees = (e) => {
    const el = document.getElementById("designs") || document.getElementById("shop");
    if (el) {
      e.preventDefault();
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  return (
    <section className={`th-hero h-${b.height}${b.layout === "centre" ? " centre" : ""}`} aria-label="Collection banner">
      {url && <div className={`th-hero-bg${b.motion === "zoom" ? " zoom" : ""}`} style={{ backgroundImage: `url("${imageUrl(url, 1920)}")`, backgroundPosition: `${b.focus} center`, "--t-focus": b.focus }} />}
      <ThemePattern pattern={theme.pattern} palette={theme.palette} />
      <ThemeEffect effect={theme.effect} />
      <div className="th-hero-in">
        {w.kicker && <span className="th-kicker">{w.kicker}</span>}
        <h2 className="th-headline">{w.headline}</h2>
        {w.tagline && <p className="th-tagline">{w.tagline}</p>}
        <a className="th-btn" href="#designs" onClick={toTees}>
          {w.button}
        </a>
      </div>
    </section>
  );
}

function Offer({ offer }) {
  const left = daysLeft(offer.ends);
  if (!offer.text || left === 0) return null;
  return (
    <div className="th-offer" role="note">
      <span>{offer.text}</span>
      {offer.code && (
        <span>
          Code <code>{offer.code}</code>
        </span>
      )}
      {Number.isFinite(left) && <span>{left === 1 ? "Last day" : `${left} days left`}</span>}
    </div>
  );
}

function Spotlight({ tee }) {
  if (!tee) return null;
  const to = `/ready-made/design/${tee.slug}`;
  return (
    <section className="th-box th-spot" aria-label="Spotlight tee">
      <Link className="th-spot-pic" to={to}>
        <img src={imageUrl(tee.img, 600)} alt={tee.name} loading="lazy" />
      </Link>
      <div style={{ display: "grid", gap: 10, minWidth: 0 }}>
        <span className="th-kicker">Spotlight</span>
        <h3>{tee.name}</h3>
        <Link className="th-btn" to={to}>
          View this tee
        </Link>
      </div>
    </section>
  );
}

function Reviews() {
  const [list, setList] = useState(null);
  useEffect(() => {
    let alive = true;
    reviewServices
      .getFeaturedReviews()
      .then((d) => alive && setList(Array.isArray(d) ? d.slice(0, 3) : []))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, []);
  if (!list?.length) return null;
  return (
    <section className="th-box th-reviews" aria-label="Reviews">
      <h3>What buyers say</h3>
      {list.map((r) => (
        <div className="th-review" key={r._id}>
          {/* (14 Dec 2026) kept 0-5: a rating outside that used to throw and break the page */}
          <b aria-label={`${starCount(r.rating)} out of 5`}>{"★".repeat(starCount(r.rating))}</b>
          <span>{r.comment}</span>
          {r.user?.name && <small>{r.user.name}</small>}
        </div>
      ))}
    </section>
  );
}

// the collection page in its theme: `grid` is the shop's own tee grid (ShopGrid), `top` what goes above it all
export function ThemedCollection({ theme, grid, top = null }) {
  const w = theme.words;
  const parts = {
    offer: <Offer offer={theme.offer} />,
    hero: <Hero theme={theme} />,
    badges: w.badges.length ? (
      <div className="th-badges">
        {w.badges.map((b) => (
          <span key={b}>{b}</span>
        ))}
      </div>
    ) : null,
    spotlight: <Spotlight tee={theme.spotTee} />,
    filters: w.filtersTitle ? <p className="th-filters-title">{w.filtersTitle}</p> : null,
    grid,
    make: (
      <section className="th-box th-make" aria-label={w.makeTitle}>
        <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
          <h3>{w.makeTitle}</h3>
          <p>{w.makeText}</p>
        </div>
        <Link className="th-btn" to={SHOPS.create.to}>
          Customize
        </Link>
      </section>
    ),
    story:
      w.storyTitle || w.storyText ? (
        <section className="th-box" aria-label={w.storyTitle || "Story"}>
          {w.storyTitle && <h3>{w.storyTitle}</h3>}
          {w.storyText && <p>{w.storyText}</p>}
        </section>
      ) : null,
    reviews: <Reviews />,
    faq: theme.faq.length ? (
      <section className="th-box th-faq" aria-label="Questions">
        <h3>Questions</h3>
        {theme.faq.map((f) => (
          <details key={f.q}>
            <summary>{f.q}</summary>
            <p>{f.a}</p>
          </details>
        ))}
      </section>
    ) : null,
    foot: w.footerLine ? <p className="th-foot">{w.footerLine}</p> : null,
  };
  return (
    <>
      {top}
      {theme.order
        .filter((k) => theme.on[k] || k === "grid")
        .map((k) => (
          <div key={k} data-th-section={k}>
            {parts[k]}
          </div>
        ))}
    </>
  );
}

// the Shop home's card for a collection with a theme
export function ThemedCollectionCard({ theme, c, to }) {
  const url = bannerOf(theme) || c.photos?.[0] || "";
  return (
    <Link className="th-card" to={to} style={themeVars(theme)} aria-label={`${c.name}: ${c.count} tees`}>
      {url && <div className="th-card-bg" style={{ backgroundImage: `url("${imageUrl(url, 900)}")`, backgroundPosition: `${theme.banner.focus} center` }} />}
      <span className="th-card-in">
        {theme.words.kicker && <span className="th-kicker">{theme.words.kicker}</span>}
        <b>{theme.words.headline || c.name}</b>
        <span>
          {c.name} · {c.count} tee{c.count === 1 ? "" : "s"}
          {c.styles?.length ? ` · ${c.styles.join(" & ")}` : ""}
        </span>
        <span className="th-btn">{theme.words.button} →</span>
      </span>
    </Link>
  );
}

// a tee's page: its collection's theme as a strip at the top (links back to the collection)
export function ThemeTeeStrip({ theme, name, to }) {
  const url = bannerOf(theme);
  return (
    <Link className="th-strip" to={to} style={themeVars(theme)} aria-label={`${name} collection`}>
      {url && <span className="th-strip-bg" style={{ backgroundImage: `url("${imageUrl(url, 1200)}")` }} aria-hidden="true" />}
      <span>
        {theme.words.kicker && <span className="th-kicker">{theme.words.kicker}</span>}
        <b>{theme.words.headline || name}</b>
      </span>
      <span className="th-btn">See all {name} tees</span>
    </Link>
  );
}
