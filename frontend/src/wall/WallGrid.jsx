// IDENTEE Wall (4 Dec 2026) — designs in columns, the Pinterest way (wallHelpers.splitColumns), each with its Save and
// its heart. The list is the parent's: a like or a save is told back through onChange(id, change).
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { imageUrl } from "../utils/imageUrl";
import wallService, { wallError } from "../services/wallService";
import { toast } from "react-toastify";
import { cardShape, columnsFor, makerPath, postPath, shortCount, splitColumns } from "./wallHelpers";
import { Avatar, Icons, useNeedLogin } from "./WallBits";
import SaveSheet from "./SaveSheet";

const STATE_WORDS = { waiting: "Waiting for approval", rejected: "Not approved", approved: "On the Wall" };

function Card({ post, onChange, showState }) {
  const needLogin = useNeedLogin();
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const like = () =>
    needLogin(async () => {
      if (busy) return;
      setBusy(true);
      // (shown at once; put back if the server says no)
      onChange?.(post.id, { liked: !post.liked, likes: Math.max(0, post.likes + (post.liked ? -1 : 1)) });
      try {
        const r = await wallService.like(post.id);
        onChange?.(post.id, { liked: r.liked, likes: r.likes });
      } catch (err) {
        onChange?.(post.id, { liked: post.liked, likes: post.likes });
        toast.error(wallError(err));
      } finally {
        setBusy(false);
      }
    });
  const onWall = !post.status || post.status === "approved";
  return (
    <article className="wl-card">
      <Link className="wl-pic" to={postPath(post.id)} style={{ aspectRatio: cardShape(post) }} aria-label={post.title}>
        <img src={imageUrl(post.image, 400)} srcSet={`${imageUrl(post.image, 400)} 400w, ${imageUrl(post.image, 800)} 800w`} sizes="(max-width: 700px) 50vw, 320px" alt="" loading="lazy" decoding="async" />
      </Link>
      {showState && post.status && <span className={`wl-state ${post.status === "rejected" ? "no" : post.status === "approved" ? "ok" : ""}`}>{STATE_WORDS[post.status]}</span>}
      {onWall && (
        <button type="button" className={`wl-save${post.saved ? " on" : ""}`} onClick={() => needLogin(() => setSaving(true))} aria-label={post.saved ? `Saved — change boards for ${post.title}` : `Save ${post.title} to a board`}>
          {Icons.pin(post.saved)}
          <b>{post.saved ? "Saved" : "Save"}</b>
        </button>
      )}
      <div className="wl-meta">
        <Link className="wl-name" to={postPath(post.id)}>
          {post.title}
        </Link>
        {/* (4 Dec 2026) the maker's own tee: how many carts it went into, how many were ordered */}
        {showState && post.mine && post.status === "approved" && post.tee && (
          <small className="wl-sold">
            In {post.carts || 0} cart{post.carts === 1 ? "" : "s"} · {post.orders || 0} ordered
          </small>
        )}
        <div className="wl-by">
          <Link className="wl-maker" to={makerPath(post.by.id)}>
            <Avatar by={post.by} />
            <span className="t">{post.by.name}</span>
          </Link>
          {onWall && (
            <button type="button" className={`wl-icon${post.liked ? " on" : ""}`} onClick={like} aria-pressed={post.liked} aria-label={`${post.liked ? "Unlike" : "Like"} ${post.title} (${post.likes} like${post.likes === 1 ? "" : "s"})`}>
              {Icons.heart(post.liked)}
              {post.likes > 0 && shortCount(post.likes)}
            </button>
          )}
        </div>
      </div>
      {saving && <SaveSheet post={post} onClose={() => setSaving(false)} onSaved={(saved, saves) => onChange?.(post.id, { saved, saves })} />}
    </article>
  );
}

/**
 * @param items     the designs
 * @param onChange  (id, change) a like or save changed one
 * @param loading   show grey boxes (the first page is on its way)
 * @param showState each card says "Waiting for approval" … (the owner's own list)
 */
export default function WallGrid({ items, onChange, loading = false, showState = false }) {
  const box = useRef(null);
  const [count, setCount] = useState(() => columnsFor(typeof window === "undefined" ? 1200 : window.innerWidth));
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => setCount(columnsFor(el.clientWidth));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  if (loading && !items.length) {
    const shapes = [1.3, 0.9, 1.5, 1, 1.2, 1.6, 0.8, 1.1, 1.4, 1, 1.3, 0.9];
    return (
      <div className="wl-grid" ref={box} aria-busy="true" aria-label="Loading designs">
        {Array.from({ length: count }, (_, c) => (
          <div className="wl-col" key={c}>
            {shapes.filter((_, i) => i % count === c).map((s, i) => (
              <div key={i} className="wl-skel" style={{ aspectRatio: `1 / ${s}` }} />
            ))}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="wl-grid" ref={box}>
      {splitColumns(items, count).map((col, c) => (
        <div className="wl-col" key={c}>
          {col.map((p) => (
            <Card key={p.id} post={p} onChange={onChange} showState={showState} />
          ))}
        </div>
      ))}
    </div>
  );
}
