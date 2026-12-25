// components/home/HomeSections.jsx — the sections of the storefront home page.
// Data comes from pages/Home.jsx (garment photos, shop products, videos).
import { Suspense, lazy, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { imageUrl } from "../../utils/imageUrl";
import { colourHex, isLight } from "../../utils/colours";
import { money } from "../../utils/money";
import { SHOPS } from "../../utils/shopNames";
import artDesignService from "../../services/artDesignService";
import { wearerFor } from "../../utils/wearerFor";
import { collectionInfo, collectionLink } from "../../utils/shopRules";
import aiService from "../../services/aiService";
import filmPoster from "../../assets/videos/how-it-works-laptop.jpg";

// the "How it works" video: its code and the video are only fetched when the button is tapped
const HowItWorks = lazy(() => import("../../howitworks/HowItWorks"));

const PRINTS = ["YOUR NAME", "TEAM 07", "BIRTHDAY SQUAD", "SAY IT LOUD"];
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* ---------- hero: the tee changes colour while a print is typed on it ---------- */
// The panel behind the tee takes the tee's colour (black, white and greys: the brand's gold). (25 Dec 2026, the owner:
// "this gap is not looking nice. Make the home page very attractive": the blank band under the tee went, the tee is
// bigger on a panel of its own colour, two real shop tees float beside it, the facts are a bar right below.)
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(String(hex || "").slice(i, i + 2), 16) || 0);
const isGrey = (hex) => Math.max(...rgbOf(hex)) - Math.min(...rgbOf(hex)) < 24;
// (Bottle Green's swatch is a grey-blue; its photo is a true green)
const washOf = (c) => (c?.slug === "bottle-green" ? "#2F7A3E" : !c || isGrey(c.hex) ? "#D9B45C" : c.hex);
// dark words on white and on bright yellow, cream words on the rest
const darkInk = (hex) => {
  const [r, g, b] = rgbOf(hex);
  return isLight(hex) || 0.299 * r + 0.587 * g + 0.114 * b > 165;
};
const FACTS = [
  ["No minimum order", "Even one tee", "M8 4 3 7l2 5 2-1v9h10v-9l2 1 2-5-5-3a4 4 0 0 1-8 0Z"],
  ["Printed true to size", "What you see is what we print", "m3 16 13-13 5 5L8 21l-5-5Zm4-4 2 2m1-5 2 2m1-5 2 2"],
  ["Cash on delivery", "Or pay online", "M3 7h18v11H3V7Zm9 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6 10v.01M18 15v.01"],
  ["Pan-India delivery", "Printed for you, then shipped", "M2 6h12v10H2V6Zm12 4h4l3 3v3h-7v-6ZM6.5 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Zm11 0a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z"],
];

// from: the lowest price of the tees to design · picks: two finished tees from the shop, floating beside the big one
export function HomeHero({ garment, colours, printCm, shopOpen, from = 0, picks = [] }) {
  const [cur, setCur] = useState(0);
  const [manual, setManual] = useState(false);
  const [pi, setPi] = useState(0); // which print
  const [typed, setTyped] = useState(0); // letters shown so far
  const calm = reduceMotion();

  // every 3.8 s: next print (and next colour, until the visitor picks one)
  useEffect(() => {
    if (calm || !colours.length) return;
    const t = setInterval(() => {
      setPi((p) => (p + 1) % PRINTS.length);
      setTyped(0);
      if (!manual) setCur((c) => (c + 1) % colours.length);
    }, 3800);
    return () => clearInterval(t);
  }, [calm, manual, colours.length]);

  // type the print letter by letter
  // (14 Dec 2026) The timer used to keep counting after the word was fully typed (and for ever when there are no
  // colours to rotate), re-drawing the hero about 12 times a second for the whole visit. It now stops at the last letter.
  useEffect(() => {
    if (calm || typed >= PRINTS[pi].length) return;
    const t = setTimeout(() => setTyped((n) => n + 1), 85);
    return () => clearTimeout(t);
  }, [calm, pi, typed]);
  const text = calm ? PRINTS[pi] : PRINTS[pi].slice(0, typed);

  const c = colours[cur] || colours[0];
  const ink = c && darkInk(c.hex) ? "#15130F" : "#F3E7C6";
  // first "choose your T-shirt" (there are several types); the colour is picked there and in the room
  const designHref = SHOPS.create.to;

  return (
    <section className="hm-hero" aria-label="Welcome">
      <div className="hm-wrap">
        <div>
          <p className="hm-eyebrow">IDENTEE — Signature streetwear</p>
          <h1>
            <span className="ln">
              <span>Wear it</span>
            </span>
            <span className="ln">
              <span>
                <span className="under">your way.</span>
              </span>
            </span>
          </h1>
          <p className="lead">{shopOpen ? "Design your own tee, shop a finished one, or make one for your whole team." : "Design your own tee, or make one for your whole team."}</p>
          <div className="ctas">
            <Link className="hm-btn ink" to={designHref}>
              {SHOPS.create.name} <span className="arr">→</span>
            </Link>
            {/* the second way that is open: the shop, or (while it is coming soon) team orders */}
            <Link className="hm-btn outline" to={shopOpen ? SHOPS.shop.to : SHOPS.team.to}>
              {shopOpen ? SHOPS.shop.name : "For a team or group"}
            </Link>
          </div>
          {colours.length > 1 && (
            <div className="hm-picker">
              <small>Try a colour</small>
              <div className="hm-dots" role="group" aria-label="Tee colour">
                {colours.map((col, i) => (
                  <button
                    key={col.slug}
                    type="button"
                    className="hm-dot"
                    style={{ background: col.hex }}
                    aria-label={col.name}
                    title={col.name}
                    aria-pressed={i === cur}
                    onClick={() => {
                      setManual(true);
                      setCur(i);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* the tee leans towards the pointer (mouse / trackpad only; not with reduced motion) */}
        <div
          className="hm-show"
          style={{ "--wash": washOf(c) }}
          onPointerMove={(e) => {
            if (calm || e.pointerType !== "mouse") return;
            const r = e.currentTarget.getBoundingClientRect();
            if (!r.width || !r.height) return;
            e.currentTarget.style.setProperty("--ry", `${(((e.clientX - r.left) / r.width) - 0.5) * 10}deg`);
            e.currentTarget.style.setProperty("--rx", `${(0.5 - (e.clientY - r.top) / r.height) * 8}deg`);
          }}
          onPointerLeave={(e) => {
            e.currentTarget.style.setProperty("--ry", "0deg");
            e.currentTarget.style.setProperty("--rx", "0deg");
          }}
        >
          <div className="hm-panel">
            {/* (the photo and the print are two layers: the photo's backdrop melts into the panel, the print must not) */}
            <div className={`hm-stage photo${c && isGrey(c.hex) && isLight(c.hex) ? " pale" : ""}`} role="img" aria-label={c ? `${garment?.label || "Tee"} in ${c.name}` : "A tee"}>
              {colours.map((col, i) => (
                <img key={col.slug} src={imageUrl(col.front, 1000)} alt="" className={i === cur ? "on" : ""} loading={i === 0 ? "eager" : "lazy"} />
              ))}
            </div>
            {c && (
              <div className="hm-stage" aria-hidden="true">
                <div className="hm-print">
                  <b className="hm-caret" style={{ color: ink }}>
                    {text}
                  </b>
                  <span style={{ color: ink }}>
                    {printCm[0]} × {printCm[1]} CM
                  </span>
                </div>
              </div>
            )}
          </div>
          {from > 0 && (
            <p className="hm-from">
              Tees from <b>{money(from)}</b>
            </p>
          )}
          {picks.slice(0, 2).map((p, i) => {
            const shown = shownOf(p);
            return (
              <Link key={p.key || p.groupId} className={`hm-pick p${i + 1}`} to={teeHref(p, shown)}>
                <img src={imageUrl(shown.image, 240)} alt="" />
                <span>
                  <b>{teeName(p).split(" – ")[0]}</b>
                  <small>{money(p.price)}</small>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
      <div className="hm-facts">
        <ul>
          {FACTS.map(([t, d, icon]) => (
            <li key={t}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={icon} />
              </svg>
              <span>
                <b>{t}</b>
                <small>{d}</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}


/* ---------- "What do you want on your tee?": every way to make it, one card each ----------
   (25 Dec 2026, the owner: "remove the unnecessary things from the home screen, keep only the most needed ones". The
   box to type an idea in, the photo studio band, the moving strip, the style videos and the closing band went.) */
// The free art library on the "Ready art" card: how many designs there are, the biggest groups, and one of them
// printed on the card's tee — so people know it's there (fetched once the page has settled; the card works without it).
function useArtTeaser() {
  const [teaser, setTeaser] = useState(null);
  useEffect(() => {
    let off = false;
    const t = setTimeout(() => {
      artDesignService
        .getArtDesigns()
        .then((list) => {
          if (off || !Array.isArray(list) || !list.length) return;
          const groups = new Map();
          for (const d of list) {
            const name = d.category?.name;
            if (!name) continue;
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(d);
          }
          const big = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
          if (!big.length) return;
          // a design with a real name (not "Car 12") from the biggest group, for the picture
          const pick = big[0][1].find((d) => !/\d/.test(d.name)) || big[0][1][0];
          setTeaser({ count: list.length, groups: big.slice(0, 2).map(([n]) => n), pic: pick.imageUrl });
        })
        .catch(() => {});
    }, 1200);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, []);
  return teaser;
}

export function HomeCreate({ colours }) {
  const art = useArtTeaser();
  // each way in goes to "choose your T-shirt" first and opens its tool once the T-shirt is picked (utils/carryStart.js)
  const go = (extra = "") => `${SHOPS.create.to}${extra.replace("&", "?")}`;
  const photo = (slug, i, back) => {
    const c = colours.find((x) => x.slug === slug) || colours[i % Math.max(1, colours.length)];
    return (back && c?.back) || c?.front;
  };
  const WAYS6 = [
    { title: "Your photo", text: "As it is, or turned into art.", to: go("&photo=1"), slug: "white", ov: <span className="ov pic photo"><img src="/home/print-sunset.webp" alt="" loading="lazy" /></span> },
    { title: "Your words", text: "Names, quotes, dates — in any font.", to: go("&start=text"), slug: "black", ov: <span className="ov" style={{ color: "#F0D585" }}>SAY IT<br />LOUD</span> },
    {
      title: "Describe it",
      text: "Type an idea and we draw it.",
      to: go("&start=draw"),
      slug: "maroon",
      ov: (
        <>
          <span className="ov pic"><img src="/home/print-tiger.webp" alt="" loading="lazy" /></span>
          <span className="say">“a roaring tiger”</span>
        </>
      ),
    },
    {
      title: "Ready art",
      text: art ? `${art.count} free designs: ${art.groups.join(", ")}…` : "Designs from our art library.",
      to: go("&start=art"),
      slug: "mustard-yellow",
      ov: art?.pic ? <span className="ov pic"><img src={imageUrl(art.pic, 400)} alt="" loading="lazy" /></span> : <span className="ov" style={{ color: "#15130F" }}>ART<br />LIBRARY</span>,
    },
    { title: "Names & numbers", text: "A different one on every tee.", to: SHOPS.team.to, slug: "bottle-green", back: true, ov: <span className="ov" style={{ color: "#fff" }}>ARUN<br /><span className="no">07</span></span> },
    { title: "Your logo", text: "For a shop, college or office.", to: go("&start=upload"), slug: "red", ov: <span className="ov dash">YOUR LOGO</span> },
  ];
  return (
    <section className="hm-sec hm-create" aria-label="What do you want on your tee?">
      <div className="hm-wrap">
        <div className="hm-head hm-head-6" data-reveal>
          <div>
            <p className="hm-eyebrow">{SHOPS.create.name}</p>
            <h2>What do you want on your tee?</h2>
          </div>
          <p>Pick a way to start. You can mix them on one tee.</p>
        </div>
        <div className="hm-six" data-reveal>
          {WAYS6.map((w, i) => (
            <Link key={w.title} className="hm-six-card" to={w.to} style={{ "--i": i }}>
              <span className="art">
                {photo(w.slug, i, w.back) && <img className="cloth" src={imageUrl(photo(w.slug, i, w.back), 900)} alt="" loading="lazy" />}
                {w.ov}
              </span>
              <b>{w.title}</b>
              <small>{w.text}</small>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- team orders: one design, everyone's own name and number, on real tees ---------- */
const ROSTER = [
  ["DIVYA", "23", "M"],
  ["ARUN", "07", "L"],
  ["KARTHIK", "10", "XL"],
];
export function HomeTeam({ colours }) {
  const tee = colours.find((c) => c.slug === "black") || colours[0];
  return (
    <section className="hm-sec tight" aria-label={SHOPS.team.name}>
      <div className="hm-wrap">
        <Link className="hm-team" to={SHOPS.team.to} data-reveal>
          <div className="label">
            <p className="hm-eyebrow">Teams, offices &amp; groups</p>
            <h2>{SHOPS.team.name}</h2>
            <p>One design for everyone, with each person’s own name, number and size.</p>
            <span className="hm-btn ink">
              Start your team order <span className="arr">→</span>
            </span>
          </div>
          {tee && (
            <div className="hm-squad" aria-hidden="true">
              {ROSTER.map(([name, no, size], i) => (
                <div key={name} className={`hm-mate m${i + 1}`}>
                  <img src={imageUrl(tee.back || tee.front, 600)} alt="" loading="lazy" />
                  <span className="back">
                    <b>{name}</b>
                    <i>{no}</i>
                  </span>
                  <small>Size {size}</small>
                </div>
              ))}
            </div>
          )}
        </Link>
      </div>
    </section>
  );
}

/* ---------- three steps (the real Design Room order) ---------- */
/* ---------- the Photo Studio, highlighted: the customer's photo as art, or print-ready ---------- */
/* ---------- "Trending now" (23 Nov 2026): the customer's photo redrawn in a look that is going round ---------- */
// The owner: "add the current trends as one feature — if the user uploads a photo it should give the GTA version of
// that … it should be in home page itself". A card for each trend the team switched on (Admin → Design Studio →
// Trends). "Try it with my photo": sign in → the Design Room: pick the tee's colour and size, then the trend's own
// assistant: the trend's logo is on the front; for the back they send a photo (three designs made from it, they pick
// one) or pick one of the trend's ready designs (studio/trends.js).
// Nothing is made for a visitor who isn't signed in.
// A trend without its own example picture shows ours for it, when there is one in public/home.
const TREND_EXAMPLE = { gta: "/home/trend-gta.webp" };
const signedIn = () => {
  try {
    return Boolean(JSON.parse(localStorage.getItem("userInfo") || "{}").token);
  } catch {
    return false;
  }
};
export function HomeTrends({ garment }) {
  const navigate = useNavigate();
  const [trends, setTrends] = useState([]);
  useEffect(() => {
    let alive = true;
    aiService
      .trends()
      .then((r) => alive && setTrends(Array.isArray(r?.trends) ? r.trends : []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (!trends.length) return null;
  const room = `/customize/${garment?.key || "oversized-tee"}`;
  const start = (t) => {
    if (!signedIn()) return navigate("/login", { state: { from: "/" } });
    // (?new=1, like "Start designing": the colour-and-size screen always comes first — with a design in progress the
    // room opened straight on it, 23 Nov 2026 live; that design and its chat go to Chats first)
    navigate(`${room}?new=1`, { state: { trend: { key: t.key, name: t.name, colours: t.colours || [] } } });
  };
  return (
    <section className="hm-trend" aria-label="Trending now">
      <div className="hm-wrap">
        <div className="hm-trend-head" data-reveal>
          <p className="hm-eyebrow">Trending now</p>
          <h2>Your photo, the way everyone’s posting it</h2>
          <p>Send a photo and we redraw it in the look of the moment. Pick the tee you like best, then wear it.</p>
        </div>
        <div className={`hm-trend-row${trends.length === 1 ? " one" : ""}`}>
          {trends.map((t) => {
            const shot = t.example ? imageUrl(t.example, 900) : TREND_EXAMPLE[t.key] || "";
            return (
              <article key={t.key} className="hm-trend-card" data-reveal>
                <div className="hm-trend-pic">{shot ? <img src={shot} alt={`A photo redrawn in ${t.name}`} loading="lazy" /> : <span aria-hidden="true">{t.name}</span>}</div>
                <div className="hm-trend-copy">
                  <h3>{t.name}</h3>
                  <ol>
                    <li>
                      <b>1</b> Pick your tee’s colour and size
                    </li>
                    <li>
                      <b>2</b> Send your photo{t.backs?.length ? " — or pick a ready design" : ""}
                    </li>
                    <li>
                      <b>3</b> Choose the back you like{t.front ? " — the logo is on the front" : ""}
                    </li>
                  </ol>
                  <button type="button" className="hm-btn gold" onClick={() => start(t)}>
                    Try it with my photo <span className="arr">→</span>
                  </button>
                  {!signedIn() && <small>You’ll sign in first — it takes a minute.</small>}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function HomeSteps() {
  const navigate = useNavigate();
  const [watching, setWatching] = useState(false);
  const steps = [
    ["Pick colour & size", "Every size from the size chart, in the colour you like."],
    ["Design in 3D", "Add words, photos or art, and turn the tee to check every side."],
    ["We print & deliver", "Printed for you and shipped across India."],
  ];
  return (
    <section className="hm-sec hm-how" aria-label="How it works">
      <div className="hm-wrap">
        <button type="button" className="hm-film" onClick={() => setWatching(true)} data-reveal>
          <img src={filmPoster} alt="" loading="lazy" />
          <span className="go">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2Z" />
            </svg>
            Watch how it works
          </span>
        </button>
        <div data-reveal>
          <p className="hm-eyebrow">{SHOPS.create.name}</p>
          <h2>How it works</h2>
          <ol className="hm-steps">
            {steps.map(([t, d], i) => (
              <li key={t}>
                <b aria-hidden="true">{i + 1}</b>
                <div>
                  <h3>{t}</h3>
                  <p>{d}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link className="hm-btn gold" to={SHOPS.create.to}>
            Start designing <span className="arr">→</span>
          </Link>
        </div>
        {watching && (
          <Suspense fallback={null}>
            <HowItWorks onClose={() => setWatching(false)} onGo={() => (setWatching(false), navigate("/customizable"))} />
          </Suspense>
        )}
      </div>
    </section>
  );
}

/* ---------- featured ready-made products ---------- */
/* ---------- SCENE Movie Products: Shop your IDENTEE's tees, just before "Create your IDENTEE" (30 Oct 2026) ---------- */
// (24 Nov 2026) the GTA and Ayyappa collections get the same row: collection = its key; its name's first word stands out
export function HomeScene({ products, total, collection = "scene" }) {
  if (products.length < 3) return null; // too few to look like a collection
  const link = collectionLink(collection);
  const info = collectionInfo(collection);
  const [first, ...rest] = String(info.name).split(" ");
  const styles = [...new Set(products.map((p) => p.garmentStyle).filter(Boolean))].sort().map((name) => {
    return { name, from: Math.min(...products.filter((p) => p.garmentStyle === name).map((p) => p.price)) };
  });
  return (
    <section className="hm-sec hm-scene" aria-label={info.name}>
      <div className="hm-wrap">
        <div className="hm-scene-head" data-reveal>
          <div>
            <p className="hm-eyebrow">{SHOPS.shop.name} · Collection</p>
            <h2>
              {collection === "scene" ? (
                <>
                  <span className="word">SCENE</span> Movie Products
                </>
              ) : (
                <>
                  <span className="word">{first}</span> {rest.join(" ")}
                </>
              )}
            </h2>
            <p>{info.text} Every one can be customized: add a name, change the colour, make it yours.</p>
          </div>
          <div className="hm-scene-styles">
            {styles.map((s) => (
              <Link key={s.name} className="hm-scene-style" to={`${link}?style=${encodeURIComponent(s.name)}`}>
                <b>{s.name}</b>
                <span>From {money(s.from)} · see the tees</span>
                <i className="arr" aria-hidden="true">→</i>
              </Link>
            ))}
          </div>
        </div>
        <div className="hm-row hm-scene-row">
          {products.map((p) => {
            const off = p.oldPrice > p.price ? Math.round(((p.oldPrice - p.price) / p.oldPrice) * 100) : 0;
            const who = wearerFor(`${p.category?.name || ""} ${p.category?.slug || ""}`);
            // the colour Home.jsx picked for this card (its picture, and the tee page opens in it)
            const shown = p.shownColour || { name: p.color, image: p.images?.[0] };
            const own = shown.name === p.color; // the card's own colour: its back picture shows on hover
            const ask = new URLSearchParams({ ...(who ? { for: who } : {}), colour: String(shown.name || "").toLowerCase().replace(/\s+/g, "-") });
            const to = p.readyDesignSlug ? `/ready-made/design/${p.readyDesignSlug}?${ask}` : `/product/${p._id}`;
            return (
              <Link key={p.key || p.groupId} className="hm-card" to={to}>
                <div className="ph">
                  {shown.image && <img src={imageUrl(shown.image, 600)} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />}
                  {own && p.images?.[1] && <img className="alt" src={imageUrl(p.images[1], 600)} alt="" loading="lazy" />}
                  {p.customisable && <span className="badge">✎ Customizable</span>}
                  <span className="quick">View tee</span>
                </div>
                <h3>{p.brandname.replace(/^[^·]*·\s*/, "")}</h3>
                {/* a Men & Women card (utils/homeScene.js) leaves the colour out, so the line fits a phone card */}
                <small className="st">{[p.garmentStyle, p.gender, p.gender === "Men & Women" ? null : shown.name].filter(Boolean).join(" · ")}</small>
                <div className="pr">
                  {money(p.price)}
                  {off > 0 && <s>{money(p.oldPrice)}</s>}
                </div>
                {p.colors?.length > 1 && (
                  <div className="sw" aria-label={`${p.colors.length} colours`}>
                    {p.colors.slice(0, 6).map((col) => (
                      <i key={col._id} style={{ background: colourHex(col.name) }} title={col.name} />
                    ))}
                  </div>
                )}
              </Link>
            );
          })}
        </div>
        <div className="hm-scene-foot" data-reveal>
          <span>✎ Customize any tee · Free shipping on {SHOPS.shop.name} orders</span>
          <Link className="hm-btn ink" to={link}>
            See all {total || products.length} tees <span className="arr">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ---------- the collections stage: GTA, Ayyappa … in one section (24 Nov 2026) ---------- */
// The owner: "in the home page the gta and ayyappa tees should be visible what we made for scene" — then, on two rows
// like SCENE's: "not like this combine both and make it. show your innovation". So one stage: a tab per collection,
// each in its own colours; a big tee that turns round (the big back picture, then the front words) and eight more.
const STAGE = {
  ayyappa: { tag: "Devotional", bg: "radial-gradient(120% 95% at 88% 8%, #8a4510 0%, #3a1c07 42%, #140b04 100%)", accent: "#F3B749", glow: "rgba(243, 183, 73, .32)" },
  gta: { tag: "Game art", bg: "radial-gradient(120% 95% at 88% 8%, #c64a62 0%, #4b2068 44%, #140a22 100%)", accent: "#FFB86B", glow: "rgba(255, 128, 160, .32)" },
  scene: { tag: "Movie art", bg: "radial-gradient(120% 95% at 88% 8%, #4a4a52 0%, #1d1d22 45%, #0d0d10 100%)", accent: "#E6D3A3", glow: "rgba(230, 211, 163, .28)" },
};
const teeHref = (p, shown) => {
  const who = wearerFor(`${p.category?.name || ""} ${p.category?.slug || ""}`);
  const ask = new URLSearchParams({ ...(who ? { for: who } : {}), colour: String(shown.name || "").toLowerCase().replace(/\s+/g, "-") });
  return p.readyDesignSlug ? `/ready-made/design/${p.readyDesignSlug}?${ask}` : `/product/${p._id}`;
};
const teeName = (p) => String(p.brandname || "").replace(/^[^·]*·\s*/, "");
const shownOf = (p) => p.shownColour || { name: p.color, image: p.images?.[0] };

export function HomeCollections({ rows }) {
  const [on, setOn] = useState(0);
  const [turned, setTurned] = useState(false); // the big tee shows its other side
  const [hold, setHold] = useState(false); // a hand on the stage: the tee stops turning by itself
  const row = rows[Math.min(on, Math.max(0, rows.length - 1))];
  const hero = row?.products[0];
  const other = hero && shownOf(hero).name === hero.color ? hero.images?.[1] : null; // its other side, when known
  // the big tee turns round every few seconds (not for visitors who ask for less motion)
  useEffect(() => {
    if (!other || hold || reduceMotion()) return undefined;
    const t = setInterval(() => setTurned((x) => !x), 3800);
    return () => clearInterval(t);
  }, [other, hold, on]);
  if (!row || !hero) return null;
  const look = STAGE[row.key] || STAGE.scene;
  const info = collectionInfo(row.key);
  const link = collectionLink(row.key);
  const shown = shownOf(hero);
  const more = row.products.slice(1, 9);
  const styles = [...new Set(row.products.map((p) => p.garmentStyle).filter(Boolean))].sort().map((name) => ({ name, from: Math.min(...row.products.filter((p) => p.garmentStyle === name).map((p) => p.price)) }));
  const pick = (i) => {
    setOn(i);
    setTurned(false);
  };
  const onKeys = (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = (on + step + rows.length) % rows.length;
    pick(i);
    e.currentTarget.querySelectorAll("[role=tab]")[i]?.focus();
  };
  return (
    <section className="hm-sec hm-cx" aria-label="Our collections">
      <div className="hm-wrap">
        <div className="hm-cx-head" data-reveal>
          <div>
            <p className="hm-eyebrow">{SHOPS.shop.name} · Collections</p>
            <h2>
              Pick your <span className="word">story</span>
            </h2>
            <p>Finished tees, ready to order. Add your name or photo to any of them.</p>
          </div>
          <div className="hm-cx-tabs" role="tablist" aria-label="Collections" onKeyDown={onKeys}>
            {rows.map((r, i) => {
              const l = STAGE[r.key] || STAGE.scene;
              const pic = shownOf(r.products[0]).image;
              return (
                <button key={r.key} type="button" role="tab" id={`cx-tab-${r.key}`} aria-controls="cx-stage" aria-selected={i === on} tabIndex={i === on ? 0 : -1} className={`hm-cx-tab${i === on ? " on" : ""}`} style={{ "--cx-accent": l.accent, "--cx-bg": l.bg }} onClick={() => pick(i)}>
                  {pic && <img src={imageUrl(pic, 160)} alt="" loading="lazy" />}
                  <span>
                    <b>{collectionInfo(r.key).name}</b>
                    <small>
                      {l.tag} · {r.total || r.products.length} tees
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div id="cx-stage" role="tabpanel" aria-labelledby={`cx-tab-${row.key}`} key={row.key} className="hm-cx-stage" style={{ "--cx-bg": look.bg, "--cx-accent": look.accent, "--cx-glow": look.glow }} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
          <div className="hm-cx-hero">
            <Link className="hm-cx-flip-link" to={teeHref(hero, shown)} aria-label={`${teeName(hero)} — see the tee`}>
              <div className={`hm-cx-flip${turned && other ? " turned" : ""}`}>
                <img className="face" src={imageUrl(shown.image, 900)} alt="" />
                {other && <img className="face rear" src={imageUrl(other, 900)} alt="" />}
              </div>
            </Link>
            <div className="hm-cx-hero-foot">
              <div>
                <b>{teeName(hero)}</b>
                <small>
                  {[hero.garmentStyle, hero.gender].filter(Boolean).join(" · ")} · {money(hero.price)}
                </small>
              </div>
              {other && (
                <button type="button" className="hm-cx-turn" onClick={() => setTurned((x) => !x)} aria-pressed={turned}>
                  <span aria-hidden="true">↻</span> {turned ? "See the back" : "See the front"}
                </button>
              )}
            </div>
          </div>

          <div className="hm-cx-side">
            <p className="hm-cx-tag">{look.tag} collection</p>
            <h3>{info.name}</h3>
            {info.text && <p className="hm-cx-text">{info.text}</p>}
            <div className="hm-cx-styles">
              {styles.map((s) => (
                <Link key={s.name} to={`${link}?style=${encodeURIComponent(s.name)}`}>
                  <b>{s.name}</b> from {money(s.from)} <i aria-hidden="true">→</i>
                </Link>
              ))}
            </div>
            <div className="hm-cx-grid">
              {more.map((p) => {
                const sh = shownOf(p);
                return (
                  <Link key={p.key || p.groupId} className="hm-cx-mini" to={teeHref(p, sh)}>
                    <span className="ph">
                      {sh.image && <img src={imageUrl(sh.image, 400)} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />}
                      {sh.name === p.color && p.images?.[1] && <img className="alt" src={imageUrl(p.images[1], 400)} alt="" loading="lazy" />}
                    </span>
                    <b>{teeName(p)}</b>
                    <small>
                      {p.garmentStyle} · {money(p.price)}
                    </small>
                  </Link>
                );
              })}
            </div>
            <Link className="hm-btn hm-cx-all" to={link}>
              See all {row.total || row.products.length} {info.name} tees <span className="arr">→</span>
            </Link>
          </div>
        </div>
        <p className="hm-cx-foot">✎ Customize any tee · Free shipping on {SHOPS.shop.name} orders</p>
      </div>
    </section>
  );
}
