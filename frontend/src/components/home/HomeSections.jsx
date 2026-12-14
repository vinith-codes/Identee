// components/home/HomeSections.jsx — the sections of the storefront home page.
// Data comes from pages/Home.jsx (garment photos, shop products, videos).
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { imageUrl } from "../../utils/imageUrl";
import { colourHex, isLight } from "../../utils/colours";
import { money } from "../../utils/money";
import { SHOPS } from "../../utils/shopNames";
import artDesignService from "../../services/artDesignService";
import { wearerFor } from "../../utils/wearerFor";
import { collectionInfo, collectionLink } from "../../utils/shopRules";
import aiService from "../../services/aiService";

const PRINTS = ["YOUR NAME", "TEAM 07", "BIRTHDAY SQUAD", "SAY IT LOUD"];
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* ---------- hero: the tee changes colour while a print is typed on it ---------- */
export function HomeHero({ garment, colours, printCm, shopOpen }) {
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
  const ink = c && isLight(c.hex) ? "#15130F" : "#F3E7C6";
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
          <p className="lead">
            {shopOpen
              ? `Create your own ${garment ? garment.label.toLowerCase() : "tee"} in our 3D design room, shop a finished one, or make one for your whole team.`
              : `Create your own ${garment ? garment.label.toLowerCase() : "tee"} in our 3D design room, or make one for your whole team.`}{" "}
            Even a single piece, printed true to your size.
          </p>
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
          className="hm-stage"
          aria-label={c ? `${garment?.label || "Tee"} in ${c.name}` : undefined}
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
          {colours.map((col, i) => (
            <img key={col.slug} src={imageUrl(col.front, 1000)} alt="" className={i === cur ? "on" : ""} loading={i === 0 ? "eager" : "lazy"} />
          ))}
          {c && (
            <div className="hm-print" aria-hidden="true">
              <b className="hm-caret" style={{ color: ink }}>
                {text}
              </b>
              <span style={{ color: ink }}>
                {printCm[0]} × {printCm[1]} CM
              </span>
            </div>
          )}
          {c && (
            <>
              <div className="hm-note n1">
                Size M<small>Print {printCm[0]} × {printCm[1]} cm</small>
              </div>
              <div className="hm-note n2">
                Turn it 360°<small>in the design room</small>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="hm-wrap">
        <div className="hm-facts">
          <span>No minimum order</span>
          <span>Printed true to size</span>
          <span>Cash on delivery</span>
          <span>Pan-India delivery</span>
        </div>
      </div>
    </section>
  );
}

/* ---------- slim marquee ---------- */
const WORDS = ["CREATE YOUR IDENTEE", "SINGLE PIECE ORDERS", "360° PREVIEW", "TEAM & GROUP TEES", "TRUE-TO-SIZE PRINTS", "SHOP YOUR IDENTEE", "PAN INDIA DELIVERY"];
export function HomeMarquee({ shopOpen }) {
  const words = WORDS.map((w) => (w === "SHOP YOUR IDENTEE" && !shopOpen ? "SHOP YOUR IDENTEE · COMING SOON" : w));
  const all = [...words, ...words, ...words, ...words];
  return (
    <div className="hm-mq" aria-hidden="true">
      <div className="track">
        {all.map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>
    </div>
  );
}

/* ---------- "What do you want on your tee?" + every way to make it ----------
   Open-ended on purpose (not a list of themes, which reads as "only these"): type any idea → the design room opens
   and the assistant takes it from there (navigation state, see DesignRoomPage `ideaLink`); or start with a tool. */
const IDEA_EXAMPLE = "Messi on the back, my name on the front";
// the box types a few ideas by itself, so people see the kind of thing they can ask for (stops once they click in)
const IDEA_EXAMPLES = [
  IDEA_EXAMPLE,
  "Our cricket team, a name and number on each tee",
  "My dog as a cartoon on the front",
  "Happy 60th Appa, with his photo",
  "Class of 2026 on the back, with all our names",
];
function useTypedExample(stop) {
  const [n, setN] = useState(0); // which example
  const [len, setLen] = useState(0); // letters shown
  const calm = reduceMotion();
  useEffect(() => {
    if (calm || stop) return;
    const full = IDEA_EXAMPLES[n].length;
    // type, hold the whole line for a moment, then the next one
    const t = setTimeout(
      () => {
        if (len < full) setLen(len + 1);
        else {
          setN((n + 1) % IDEA_EXAMPLES.length);
          setLen(0);
        }
      },
      len < full ? 45 : 2200,
    );
    return () => clearTimeout(t);
  }, [n, len, calm, stop]);
  // stopped (they clicked in or typed): the current example in full, not a half-typed line
  return calm ? IDEA_EXAMPLE : stop ? IDEA_EXAMPLES[n] : IDEA_EXAMPLES[n].slice(0, len);
}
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
  const navigate = useNavigate();
  const [idea, setIdea] = useState("");
  const [missing, setMissing] = useState(false);
  const [focused, setFocused] = useState(false);
  const example = useTypedExample(focused || idea.length > 0);
  // each way in goes to "choose your T-shirt" first and opens its tool once the T-shirt is picked (utils/carryStart.js)
  const go = (extra = "") => `${SHOPS.create.to}${extra.replace("&", "?")}`;
  const photo = (slug, i) => (colours.find((c) => c.slug === slug) || colours[i % Math.max(1, colours.length)])?.front;
  const submit = (e) => {
    e.preventDefault();
    const text = idea.trim();
    if (text.length < 3) return setMissing(true);
    navigate(SHOPS.create.to, { state: { idea: text } });
  };
  const WAYS6 = [
    { title: "Your photo", text: "As it is, or turned into art.", to: go("&photo=1"), slug: "white", ov: <span className="ov box">YOUR<br />PHOTO</span> },
    { title: "Your words", text: "Names, quotes, dates — in any font.", to: go("&start=text"), slug: "black", ov: <span className="ov" style={{ color: "#F0D585", fontSize: 15 }}>SAY IT<br />LOUD</span> },
    { title: "Describe it", text: "We draw what you describe.", to: go("&start=draw"), slug: "navy", ov: <span className="ov" style={{ color: "#fff" }}>✦ DRAWN<br />FOR YOU</span> },
    {
      title: "Ready art",
      text: art ? `${art.count} free designs: ${art.groups.join(", ")}…` : "Designs from our art library.",
      to: go("&start=art"),
      slug: "cream",
      ov: art?.pic ? <span className="ov pic"><img src={imageUrl(art.pic, 240)} alt="" loading="lazy" /></span> : <span className="ov" style={{ color: "#7A5B12" }}>◆ ART<br />LIBRARY</span>,
    },
    { title: "Names & numbers", text: "A different one on every tee.", to: SHOPS.team.to, slug: "bottle-green", ov: <span className="ov" style={{ color: "#fff" }}>ARUN<br /><span style={{ fontSize: 22 }}>07</span></span> },
    { title: "Your logo", text: "For a shop, college or office.", to: go("&start=upload"), slug: "red", ov: <span className="ov dash">YOUR LOGO</span> },
  ];
  return (
    <section className="hm-sec hm-create" aria-label="What do you want on your tee?">
      <div className="hm-wrap">
        <div className="hm-ask" data-reveal>
          <p className="hm-eyebrow">{SHOPS.create.name}</p>
          <h2>What do you want on your tee?</h2>
          <p className="sub">Type it in your own words: a name, a quote, a photo idea, your team. The design room opens with it, and the assistant helps you finish it.</p>
          <form className={`hm-askbox${missing ? " bad" : ""}`} onSubmit={submit}>
            <input
              value={idea}
              onChange={(e) => {
                setIdea(e.target.value);
                if (missing) setMissing(false);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={`Try: “${example}”`}
              aria-label="Describe what you want on your tee"
              maxLength={2000}
            />
            <button type="submit">Create it <span className="arr">→</span></button>
          </form>
          {missing && <p className="hm-askmiss" role="alert">Type your idea first — a few words are enough. Or pick a way to start below.</p>}
          {/* (the "Or start with" links were taken off: the six cards below do the same, bigger) */}
        </div>

        <div className="hm-head hm-head-6" data-reveal>
          <div>
            <h2>Anything you can imagine</h2>
          </div>
          <p>Six ways to make it — mix them on one tee: front, back and sleeves.</p>
        </div>
        <div className="hm-six" data-reveal>
          {WAYS6.map((w, i) => (
            <Link key={w.title} className="hm-six-card" to={w.to} style={{ "--i": i }}>
              <span className="art">
                {photo(w.slug, i) && <img src={imageUrl(photo(w.slug, i), 420)} alt="" loading="lazy" />}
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

/* ---------- three ways to shop ---------- */
// the team card's jersey shows each person in turn — everyone gets their own name and number
const ROSTER = [
  ["ARUN", "07", "L"],
  ["KARTHIK", "10", "XL"],
  ["DIVYA", "23", "M"],
];
export function HomeWays({ garment, customPhoto, stackPhotos, custom, ready, shopOpen }) {
  const [who, setWho] = useState(0);
  useEffect(() => {
    if (reduceMotion()) return;
    const t = setInterval(() => setWho((n) => (n + 1) % ROSTER.length), 2400);
    return () => clearInterval(t);
  }, []);
  const [pName, pNumber] = ROSTER[who];
  return (
    <section className="hm-sec" id="shop" aria-label="Three ways to shop">
      <div className="hm-wrap">
        <div className="hm-head" data-reveal>
          <div>
            <p className="hm-eyebrow">Shop</p>
            <h2>Three ways to wear IDENTEE</h2>
          </div>
          <p>Make something that's only yours, choose a finished design ready to wear, or dress your whole team.</p>
        </div>
        <div className="hm-ways">
          <Link className="hm-way custom" to={SHOPS.create.to} data-reveal="draw"
            onMouseEnter={(e) => {
              const el = e.currentTarget;
              el.classList.remove("draw");
              void el.offsetWidth; // restart the drawing
              el.classList.add("draw");
            }}
          >
            {customPhoto && <img className="photo" src={imageUrl(customPhoto, 900)} alt="" />}
            <svg className="art" viewBox="0 0 200 200" aria-hidden="true">
              <path className="g" d="M30 150 C 40 60, 90 40, 100 100 S 160 160, 170 60" />
              <path d="M40 176 L 160 176" />
              <path d="M70 120 L 100 70 L 130 120 Z" />
            </svg>
            <div className="label">
              <p className="hm-eyebrow">Design it yourself</p>
              <h3>{SHOPS.create.name}</h3>
              <p>Your text, photos or artwork, placed exactly where you want and shown at its real size.</p>
              {custom.count > 0 && (
                <div className="meta">
                  {custom.count === 1 && garment ? garment.label : `${custom.count} garments`}
                  {custom.fromPrice ? ` · from ${money(custom.fromPrice)}` : ""}
                </div>
              )}
              <span className="hm-btn ink">
                Start designing <span className="arr">→</span>
              </span>
            </div>
          </Link>
          <Link className="hm-way ready" to={SHOPS.shop.to} data-reveal="draw" style={{ "--i": 1 }}>
            {stackPhotos.length > 0 && (
              <div className="hm-stack" aria-hidden="true">
                {stackPhotos.slice(0, 3).map((src, i) => (
                  <img key={src + i} src={imageUrl(src, 600)} alt="" loading="lazy" />
                ))}
              </div>
            )}
            <div className="label">
              <p className="hm-eyebrow">Ready to wear</p>
              <h3>{SHOPS.shop.name}</h3>
              <p>{shopOpen ? "Finished designs in every size, ready to ship." : "Finished designs in every size, ready to ship — on their way."}</p>
              {shopOpen && ready.collectionCount > 0 && (
                <div className="meta">
                  {ready.collectionCount} {ready.collectionCount === 1 ? "collection" : "collections"} · {ready.productCount} {ready.productCount === 1 ? "tee" : "tees"}
                </div>
              )}
              {shopOpen ? (
                <span className="hm-btn gold">
                  Shop now <span className="arr">→</span>
                </span>
              ) : (
                <span className="hm-soon">Coming soon</span>
              )}
            </div>
          </Link>
          <Link className="hm-way team" to={SHOPS.team.to} data-reveal="draw" style={{ "--i": 2 }}>
            <div className="hm-roster" aria-hidden="true">
              {ROSTER.map(([n, no, s], i) => (
                <span key={n} className={i === who ? "on" : ""}>
                  {n} · {Number(no)} · {s}
                </span>
              ))}
            </div>
            <div className="hm-jersey" aria-hidden="true">
              <svg viewBox="0 0 200 210">
                <path d="M62 14 L20 34 L4 84 L34 94 L40 74 L40 202 L160 202 L160 74 L166 94 L196 84 L180 34 L138 14 C 128 26, 72 26, 62 14 Z" fill="#15130F" />
                {/* the team's / company's own logo goes here */}
                <rect x="58" y="40" width="84" height="30" rx="6" fill="rgba(240,213,133,0.08)" stroke="#E6D3A3" strokeWidth="1.6" strokeDasharray="5 4" />
                <circle cx="69" cy="55" r="6" fill="#C9A24B" />
                <text x="69" y="59" textAnchor="middle" fill="#15130F" style={{ font: "800 11px Inter, Arial, sans-serif" }}>+</text>
                <text x="79" y="58.5" textAnchor="start" fill="#E6D3A3" style={{ font: "700 9.5px Inter, Arial, sans-serif", letterSpacing: "0.05em" }}>YOUR LOGO</text>
                <g key={who} className="hm-flip">
                  <text x="100" y="92" textAnchor="middle" fill="#FFFFFF" style={{ font: "800 19px Inter, Arial, sans-serif", letterSpacing: "0.08em" }}>{pName}</text>
                  <text x="100" y="172" textAnchor="middle" fill="#B8912F" style={{ font: "800 78px 'Bricolage Grotesque', Arial, sans-serif" }}>{pNumber}</text>
                </g>
              </svg>
            </div>
            <div className="label">
              <p className="hm-eyebrow">Teams, offices &amp; groups</p>
              <h3>{SHOPS.team.name}</h3>
              <p>One design for everyone: your logo, and each person’s own name, number and size. For sports teams, colleges, offices, events and family trips.</p>
              <span className="hm-btn ink">
                Start your team order <span className="arr">→</span>
              </span>
            </div>
          </Link>
        </div>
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

export function HomePhoto() {
  // straight into the design room, which opens the Photo Studio (?photo=1)
  const href = `${SHOPS.create.to}?photo=1`; // choose the T-shirt first, then the room opens the Photo tab
  // a big tee with a face on it, made in our own design room (3D previews, saved in public/home): they take turns
  const tees = [
    ["/home/photo-tee-leo.jpg", "Vijay · LEO", "on the back of a navy oversized tee"],
    ["/home/photo-tee-messi.jpg", "Messi", "on the front of a navy oversized tee"],
  ];
  const [on, setOn] = useState(0);
  useEffect(() => {
    if (reduceMotion()) return;
    const t = setInterval(() => setOn((n) => (n + 1) % tees.length), 4200);
    return () => clearInterval(t);
  }, [tees.length]);
  return (
    <section className="hm-photo" aria-label="Your photo on a tee">
      <div className="hm-wrap hm-photo-in">
        <div className="hm-photo-copy" data-reveal>
          <p className="hm-eyebrow">New · Photo studio</p>
          <h2>Your photo, on a tee</h2>
          <p>
            Upload a photo of anyone or anything you love. Turn it into art, or keep it a photo with the background removed,
            ready to print. Then see it on your tee in 3D.
          </p>
          <ol>
            <li><b>1</b> Upload your photo</li>
            <li><b>2</b> Pick art or print-ready</li>
            <li><b>3</b> Add it to your tee</li>
          </ol>
          <Link className="hm-btn gold" to={href}>
            Start with your photo <span className="arr">→</span>
          </Link>
        </div>
        <Link className="hm-photo-show" to={href} data-reveal aria-label="Start with your photo">
          {tees.map(([src], i) => (
            <img key={src} src={src} alt="" className={i === on ? "on" : ""} loading="lazy" />
          ))}
          <span className="hm-photo-tag" key={on}>
            <b>{tees[on][1]}</b>
            <small>{tees[on][2]}</small>
          </span>
        </Link>
      </div>
    </section>
  );
}

export function HomeSteps() {
  const steps = [
    ["Pick colour & size", "Every print area is shown at its real size in cm for the size you choose."],
    ["Design in 3D", "Add text, photos or art, then turn the tee 360° to check every side."],
    ["We print & deliver", "Printed from 300 DPI files and shipped across India."],
  ];
  return (
    <section className="hm-sec" style={{ paddingTop: 0 }} aria-label="How it works">
      <div className="hm-wrap">
        <div className="hm-head" data-reveal>
          <div>
            <p className="hm-eyebrow">{SHOPS.create.name}</p>
            <h2>From idea to doorstep</h2>
          </div>
          <p>The design room walks you through it, one step at a time.</p>
        </div>
        <ol className="hm-steps" data-reveal="steps" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {steps.map(([t, d], i) => (
            <li key={t} className="hm-step" style={{ "--i": i }}>
              <div className="n" aria-hidden="true">
                {i + 1}
              </div>
              <h3>{t}</h3>
              <p>{d}</p>
            </li>
          ))}
        </ol>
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
            <p>Finished tees from our collections, printed big and true to size. Every one can be customized: add a name or a photo, make it yours.</p>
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

/* ---------- style outlook: the three videos (Admin → Video banners) ---------- */
export function HomeOutlook({ main, side1, side2 }) {
  // gentle depth: each video drifts at its own speed while scrolling
  useEffect(() => {
    if (reduceMotion()) return;
    const vids = [...document.querySelectorAll(".hm-vid video[data-par]")];
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() =>
        vids.forEach((v) => {
          const r = v.parentElement.getBoundingClientRect();
          if (r.bottom < 0 || r.top > window.innerHeight) return;
          v.style.transform = `translateY(${(r.top + r.height / 2 - window.innerHeight / 2) * Number(v.dataset.par)}px)`;
        }),
      );
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <section className="hm-sec" style={{ paddingTop: 0 }} aria-label="Style outlook">
      <div className="hm-wrap">
        <div className="hm-head" data-reveal>
          <div>
            <p className="hm-eyebrow">Style outlook</p>
            <h2>Simplicity, made bold</h2>
          </div>
          <p>Crafted essentials with an excellent purpose.</p>
        </div>
        <div className="hm-ed">
          <Vid src={main} par={-0.06} />
          <div className="hm-ed-side">
            <Vid src={side1} par={-0.1} />
            <Vid src={side2} par={-0.04} />
          </div>
        </div>
      </div>
    </section>
  );
}

// (14 Dec 2026, phones) The three videos (about 7 MB together) used to download as soon as the home page opened, even
// far below the screen. Now a video loads only when it comes near the screen and plays only while it is on screen;
// on a phone set to save data, or on a very slow (2G) connection, it doesn't load at all (the box keeps its colour).
const slowOrSaving = () => {
  const c = typeof navigator !== "undefined" ? navigator.connection : null;
  return Boolean(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || "")));
};
function Vid({ src, par }) {
  const ref = useRef(null);
  // (a very old browser that can't tell when the video is near: loads it at once, as before)
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined" && !slowOrSaving());
  useEffect(() => {
    const v = ref.current;
    if (!v || slowOrSaving() || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setNear(true);
          v.play?.()?.catch?.(() => {});
        } else v.pause?.();
      },
      { rootMargin: "300px 0px" },
    );
    io.observe(v);
    return () => io.disconnect();
  }, [src]);
  return (
    <div className="hm-vid">
      <video ref={ref} key={src} src={near ? src : undefined} autoPlay={near} muted loop playsInline preload="none" data-par={par} />
    </div>
  );
}

/* ---------- closing band ---------- */
export function HomeFinal({ photos }) {
  const half = Math.ceil(photos.length / 2);
  const a = photos.slice(0, half);
  const b = photos.slice(half).length ? photos.slice(half) : photos;
  const col = (list) => [...list, ...list, ...list].map((src, i) => <img key={src + i} src={imageUrl(src, 500)} alt="" loading="lazy" />);
  return (
    <section className="hm-sec hm-final" aria-label={SHOPS.create.name}>
      <div className="hm-wrap">
        <div data-reveal>
          <p className="hm-eyebrow">Your style, your story</p>
          <h2>
            Walk into the <em>design room.</em>
          </h2>
          <p>Drop in your artwork, place it, turn the tee around and see it exactly as it will be printed.</p>
          <Link className="hm-btn gold" to={SHOPS.create.to}>
            Start designing <span className="arr">→</span>
          </Link>
        </div>
        {photos.length > 1 && (
          <div className="hm-cols" aria-hidden="true">
            <div className="hm-col">{col(a)}</div>
            <div className="hm-col down">{col(b)}</div>
          </div>
        )}
      </div>
    </section>
  );
}
