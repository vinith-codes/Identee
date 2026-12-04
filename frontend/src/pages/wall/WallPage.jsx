// IDENTEE Wall (4 Dec 2026) — the feed: everyone's approved designs in columns, with New / Most liked / Following, a
// search and tag chips. The view lives in the address (?tab=&q=&tag=), so it can be shared and Back returns to it.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import wallService, { wallError } from "../../services/wallService";
import { useWallOpen } from "../../utils/wallOpen";
import { MY_WALL, WALL, WALL_TABS, wallAddress, withPost } from "../../wall/wallHelpers";
import { Icons, TeamNote, WallClosed, loggedIn, useNeedLogin } from "../../wall/WallBits";
import WallGrid from "../../wall/WallGrid";
import PostSheet from "../../wall/PostSheet";

// The search box (it starts afresh whenever the address's search changes: `key`).
function SearchBox({ q, onSearch }) {
  const [typed, setTyped] = useState(q);
  return (
    <form className="wl-search" role="search" onSubmit={(e) => (e.preventDefault(), onSearch(typed.trim()))}>
      {Icons.search}
      <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search designs — tiger, christmas, team…" aria-label="Search the Wall" enterKeyHint="search" maxLength={60} />
      {typed && (
        <button type="button" className="wl-clear" aria-label="Clear the search" onClick={() => (setTyped(""), q && onSearch(""))}>
          ✕
        </button>
      )}
    </form>
  );
}

// One view of the feed (a tab, a search, a tag) — it starts afresh for each view (`key`), so it opens on grey boxes.
function Feed({ tab, q, tag, go, onPost }) {
  const navigate = useNavigate();
  const needLogin = useNeedLogin();
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);

  useEffect(() => {
    let alive = true;
    wallService
      .feed({ tab, q, tag, page: 1 })
      .then((r) => {
        if (!alive) return;
        setItems(r.items || []);
        setPages(r.pages || 1);
        setTotal(r.total || 0);
        setNeedsLogin(Boolean(r.needLogin));
      })
      .catch((err) => alive && setError(wallError(err, "The Wall could not be loaded. Please try again.")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [tab, q, tag]);

  const loadMore = useCallback(() => {
    if (more || loading || page >= pages) return;
    setMore(true);
    wallService
      .feed({ tab, q, tag, page: page + 1 })
      .then((r) => {
        // (a design posted meanwhile shifts the pages: one already shown is not shown twice)
        setItems((cur) => [...cur, ...(r.items || []).filter((p) => !cur.some((c) => c.id === p.id))]);
        setPage(page + 1);
        setPages(r.pages || 1);
      })
      .catch(() => {})
      .finally(() => setMore(false));
  }, [more, loading, page, pages, tab, q, tag]);
  // more designs come as the end of the list nears
  const end = useRef(null);
  useEffect(() => {
    const el = end.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const watch = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && loadMore(), { rootMargin: "600px 0px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [loadMore]);

  const looking = Boolean(q || tag);
  if (error)
    return (
      <div className="wl-empty" role="alert">
        <h2>Something went wrong</h2>
        <p>{error}</p>
        <button type="button" className="wl-btn dark" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    );
  if (!loading && !items.length)
    return (
      <div className="wl-empty">
        {tab === "following" && needsLogin ? (
          <>
            <h2>See designs from makers you follow</h2>
            <p>Log in, follow the makers you like, and their new designs show up here first.</p>
            <button type="button" className="wl-btn dark" onClick={() => needLogin(() => {})}>
              Log in
            </button>
          </>
        ) : tab === "following" ? (
          <>
            <h2>Nothing here yet</h2>
            <p>Follow a maker from any design’s page, and their designs show up here.</p>
            <button type="button" className="wl-btn dark" onClick={() => go({ tab: "new" })}>
              Browse new designs
            </button>
          </>
        ) : looking ? (
          <>
            <h2>No designs found</h2>
            <p>Try another word or tag — or be the first to post one.</p>
            <button type="button" className="wl-btn dark" onClick={() => navigate(wallAddress({ tab }))}>
              Show all designs
            </button>
          </>
        ) : (
          <>
            <h2>The Wall is waiting for its first tee</h2>
            <p>Post a tee you designed — once our team approves it, everyone can see it, save it and order it.</p>
            <button type="button" className="wl-btn gold" onClick={onPost}>
              {Icons.plus} Post a tee
            </button>
          </>
        )}
      </div>
    );
  return (
    <>
      {looking && !loading && (
        <p className="wl-fine" style={{ marginTop: 0 }} aria-live="polite">
          {total} design{total === 1 ? "" : "s"} {q ? `for “${q}”` : ""} {tag ? `tagged #${tag}` : ""}
        </p>
      )}
      <WallGrid items={items} loading={loading} onChange={(id, change) => setItems((cur) => withPost(cur, id, change))} />
      <div className="wl-more" ref={end}>
        {page < pages && (
          <button type="button" className="wl-btn" onClick={loadMore} disabled={more}>
            {more ? "Loading…" : "Show more"}
          </button>
        )}
      </div>
    </>
  );
}

export default function WallPage() {
  const { open, known, team } = useWallOpen();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const needLogin = useNeedLogin();
  const tab = WALL_TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "new";
  const q = params.get("q") || "";
  const tag = params.get("tag") || "";
  const [tags, setTags] = useState([]);
  // ?post=1 opens the post form; ?post=<a My designs id> opens it with that tee (My designs → "Post to the Wall")
  const startDesign = /^[0-9a-f]{24}$/i.test(params.get("post") || "") ? params.get("post") : "";
  const [posting, setPosting] = useState(() => (params.get("post") === "1" || Boolean(startDesign)) && Boolean(loggedIn()));

  useEffect(() => {
    if (!open) return;
    wallService.tags().then((t) => setTags(Array.isArray(t) ? t : [])).catch(() => {});
  }, [open]);

  if (known && !open) return <WallClosed />;
  const go = (change) => navigate(wallAddress({ tab, q, tag, ...change }));
  const post = () => needLogin(() => setPosting(true));

  return (
    <div className="wl">
      <div className="wl-wrap">
        {team && <TeamNote />}
        <header className="wl-head">
          <div>
            <p className="wl-eyebrow">Made by you</p>
            <h1 className="wl-title">{WALL.name}</h1>
            <p className="wl-sub">Tees designed by the IDENTEE community. Save the ones you love, follow their makers, and order any of them in your size.</p>
          </div>
          <div className="wl-actions">
            <button type="button" className="wl-btn gold" onClick={post}>
              {Icons.plus} Post a tee
            </button>
            <Link className="wl-btn" to={MY_WALL} onClick={(e) => !loggedIn() && (e.preventDefault(), navigate("/login", { state: { from: MY_WALL } }))}>
              My Wall
            </Link>
          </div>
        </header>

        <div className="wl-bar">
          <SearchBox key={q} q={q} onSearch={(words) => go({ q: words })} />
          <div className="wl-tabs" role="tablist" aria-label="Which designs">
            {WALL_TABS.map((t) => (
              <button type="button" key={t.key} role="tab" aria-selected={tab === t.key} className={`wl-tab${tab === t.key ? " on" : ""}`} onClick={() => go({ tab: t.key })}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        {(tags.length > 0 || tag) && (
          <div className="wl-chips" aria-label="Tags">
            {tag && !tags.some((t) => t.tag === tag) && (
              <button type="button" className="wl-chip on" onClick={() => go({ tag: "" })}>
                #{tag} ✕
              </button>
            )}
            {tags.map((t) => (
              <button type="button" key={t.tag} className={`wl-chip${tag === t.tag ? " on" : ""}`} aria-pressed={tag === t.tag} onClick={() => go({ tag: tag === t.tag ? "" : t.tag })}>
                #{t.tag} <span>{t.count}</span>
              </button>
            ))}
          </div>
        )}
        {open && <Feed key={`${tab}|${q}|${tag}`} tab={tab} q={q} tag={tag} go={go} onPost={post} />}
      </div>
      {/* (closing it takes ?post= off the address, so the form doesn't open with that tee again) */}
      {posting && (
        <PostSheet
          startDesign={startDesign}
          onClose={() => {
            setPosting(false);
            if (params.has("post")) navigate(wallAddress({ tab, q, tag }), { replace: true });
          }}
        />
      )}
    </div>
  );
}
