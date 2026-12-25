// IDENTEE Wall (4 Dec 2026) — one tee: its pictures big (front, back, sleeves), its maker (with Follow), Like, Save,
// the sizes and Add to cart / Buy now (the tee as it is — nothing can be changed), the comments, and more like it.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { toast } from "react-toastify";
import { imageUrl } from "../../utils/imageUrl";
import wallService, { wallError } from "../../services/wallService";
import customizationService from "../../services/customizationService";
import { fetchCart } from "../../redux/slices/cartWishlistSlice";
import PriceTag from "../../components/PriceTag";
import { useWallOpen } from "../../utils/wallOpen";
import { LIMITS, MY_WALL, WALL, filesNote, makerPath, pickedSizes, shortCount, timeAgo, wallAddress, withPost } from "../../wall/wallHelpers";
import { Avatar, Icons, Sheet, TeamNote, WallClosed, loggedIn, useNeedLogin } from "../../wall/WallBits";
import WallGrid from "../../wall/WallGrid";
import SaveSheet from "../../wall/SaveSheet";
import { designAddedToCart, noteTee, teeViewed, wallTee } from "../../utils/shopSteps";

const STATE_NOTE = {
  waiting: "Only you can see this for now: it is waiting for our team’s approval.",
  rejected: "This design was not approved, so only you can see it.",
};

function Comments({ post, onCount }) {
  const needLogin = useNeedLogin();
  const [list, setList] = useState(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    wallService
      .comments(post.id)
      .then((r) => alive && setList(Array.isArray(r) ? r : []))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [post.id]);
  const send = (e) => {
    e.preventDefault();
    needLogin(async () => {
      if (busy || text.trim().length < 2) return;
      setBusy(true);
      try {
        const c = await wallService.addComment(post.id, text.trim());
        setList((cur) => [...(cur || []), c]);
        setText("");
        toast.success("Thanks — your comment shows once our team has approved it.");
      } catch (err) {
        toast.error(wallError(err));
      } finally {
        setBusy(false);
      }
    });
  };
  const remove = async (c) => {
    try {
      await wallService.removeComment(c.id);
      setList((cur) => cur.filter((x) => x.id !== c.id));
      if (!c.waiting) onCount?.(-1);
    } catch (err) {
      toast.error(wallError(err));
    }
  };
  const report = (c) =>
    needLogin(async () => {
      try {
        await wallService.report(post.id, "Reported comment", c.id);
        toast.success("Thanks — our team will look at it.");
      } catch (err) {
        toast.error(wallError(err));
      }
    });
  return (
    <section aria-label="Comments">
      <h2 className="wl-h2">Comments{list?.length ? ` (${list.filter((c) => !c.waiting).length})` : ""}</h2>
      {list === null ? (
        <div className="wl-skel" style={{ height: 48 }} />
      ) : list.length ? (
        list.map((c) => (
          <div className="wl-comment" key={c.id}>
            <Avatar by={c.by} size={32} />
            <div>
              <Link to={makerPath(c.by.id)}>
                <b>{c.by.name}</b>
              </Link>{" "}
              <small>
                {c.waiting ? "waiting for approval" : timeAgo(c.at)}
                {c.mine ? (
                  <button type="button" className="x" onClick={() => remove(c)}>
                    Delete
                  </button>
                ) : (
                  <button type="button" className="x" onClick={() => report(c)}>
                    Report
                  </button>
                )}
              </small>
              <p>{c.text}</p>
            </div>
          </div>
        ))
      ) : (
        <p className="wl-fine" style={{ margin: 0 }}>No comments yet. Say something kind.</p>
      )}
      {/* (the maker sees their own design's state: they can write under it once it is on the Wall) */}
      {post.status && post.status !== "approved" ? null : (
        <form className="wl-write" onSubmit={send}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={LIMITS.comment} placeholder="Add a comment" aria-label="Add a comment" />
          <button type="submit" className="wl-btn dark" disabled={busy || text.trim().length < 2}>
            {busy ? "…" : "Send"}
          </button>
        </form>
      )}
    </section>
  );
}

// (one design per address: a new address — "More like this" — starts the page afresh, at its top)
export default function WallPostPage() {
  const { id } = useParams();
  return <PostView key={id} id={id} />;
}

function PostView({ id }) {
  const { open, known, team } = useWallOpen();
  const navigate = useNavigate();
  const needLogin = useNeedLogin();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [side, setSide] = useState(0);
  const [qtys, setQtys] = useState({});
  const [msg, setMsg] = useState(null);
  const dispatch = useDispatch();
  const [saving, setSaving] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    window.scrollTo(0, 0);
    wallService
      .one(id)
      .then((r) => {
        if (!alive) return;
        setData(r);
        if (r?.shop) teeViewed(wallTee(r.post), r.shop.price); // Google Analytics (25 Dec 2026), without the title
      })
      .catch((err) => alive && setError(wallError(err, "That design could not be loaded.")));
    return () => {
      alive = false;
    };
  }, [id, open]);

  if (known && !open) return <WallClosed />;
  if (error)
    return (
      <div className="wl">
        <div className="wl-wrap">
          <div className="wl-empty" role="alert">
            <h2>This design is not on the Wall</h2>
            <p>{error}</p>
            <Link className="wl-btn dark" to={WALL.to}>
              Back to the Wall
            </Link>
          </div>
        </div>
      </div>
    );
  if (!data)
    return (
      <div className="wl">
        <div className="wl-wrap">
          <div className="wl-one" aria-busy="true">
            <div className="wl-skel" style={{ aspectRatio: "1 / 1.1" }} />
            <div className="wl-skel" style={{ height: 260 }} />
          </div>
        </div>
      </div>
    );

  const { post, maker } = data;
  const onWall = !post.status || post.status === "approved";
  // the tee's pictures (front, back, sleeves); the one shown
  const pics = post.tee?.sides?.length ? post.tee.sides : [{ side: "front", label: "", url: post.image }];
  const at = Math.min(side, pics.length - 1);
  const shown = pics[at];
  const set = (change) => setData((d) => ({ ...d, post: { ...d.post, ...(typeof change === "function" ? change(d.post) : change) } }));
  const like = () =>
    needLogin(async () => {
      if (busy) return;
      setBusy("like");
      try {
        const r = await wallService.like(post.id);
        set({ liked: r.liked, likes: r.likes });
      } catch (err) {
        toast.error(wallError(err));
      } finally {
        setBusy("");
      }
    });
  const follow = () =>
    needLogin(async () => {
      if (busy) return;
      setBusy("follow");
      try {
        const r = await wallService.follow(maker.id);
        setData((d) => ({ ...d, maker: { ...d.maker, followed: r.followed, followers: r.followers } }));
      } catch (err) {
        toast.error(wallError(err));
      } finally {
        setBusy("");
      }
    });
  // Add to cart / Buy now: the buyer's own copy of the tee (locked: only sizes are picked), then the cart or Buy now.
  // Log in first, so it can be kept in their cart.
  const shop = data.shop;
  const sizes = shop?.sizes || [];
  const chosen = pickedSizes(qtys, sizes);
  const pieces = chosen.reduce((n, c) => n + c.qty, 0);
  const setQty = (size, n) => (setMsg(null), setQtys((q) => ({ ...q, [size]: Math.max(0, Math.min(99, n)) })));
  const chartRow = (size) => (shop?.sizeChart || []).find((r) => r.size === size);
  const order = (how) =>
    needLogin(async () => {
      if (busy) return;
      if (!pieces) return setMsg({ text: "Pick at least one size.", bad: true });
      setBusy(how);
      setMsg(null);
      try {
        const copy = await wallService.copy(post.id);
        noteTee(copy.customizationId, wallTee(post));
        if (how === "buy") {
          navigate(`/buy-now/${copy.customizationId}`, {
            state: { product: { _id: copy.customizationId, brandname: post.title, images: post.image ? [post.image] : [], price: shop.price }, items: chosen, isCustomization: true },
          });
          return;
        }
        const added = await customizationService.addDesignToCart(copy.customizationId, chosen);
        designAddedToCart(copy.customizationId, wallTee(post), chosen, added?.cartItems);
        const me = loggedIn();
        if (me?.token) dispatch(fetchCart(me.token));
        setMsg({ text: `Added ${pieces} tee${pieces === 1 ? "" : "s"} to your cart.` });
        setQtys({});
      } catch (err) {
        setMsg({ text: wallError(err, "That didn’t work just now. Please try again."), bad: true });
      } finally {
        setBusy("");
      }
    });
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: `${post.title} — ${WALL.name}`, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch {
      /* the share sheet was closed */
    }
  };
  const sendReport = async (e) => {
    e.preventDefault();
    try {
      await wallService.report(post.id, reason.trim());
      setReporting(false);
      setReason("");
      toast.success("Thanks — our team will look at it.");
    } catch (err) {
      toast.error(wallError(err));
    }
  };
  const remove = async () => {
    if (!window.confirm(`Delete “${post.title}” from the Wall? It also leaves everyone’s boards. This can’t be undone.`)) return;
    try {
      await wallService.remove(post.id);
      toast.success("Deleted from the Wall");
      navigate(MY_WALL);
    } catch (err) {
      toast.error(wallError(err));
    }
  };

  return (
    <div className="wl">
      <div className="wl-wrap">
        {team && <TeamNote />}
        <Link className="wl-back" to={WALL.to}>
          {Icons.back} {WALL.name}
        </Link>
        {post.status && STATE_NOTE[post.status] && (
          <p className="wl-note" role="status">
            {STATE_NOTE[post.status]}
            {post.status === "rejected" && post.reason ? ` Why: ${post.reason}` : ""}
          </p>
        )}
        <div className="wl-one">
          <div className="wl-gallery">
            <div className="wl-stage tee">
              <img src={imageUrl(shown.url, 1200)} alt={`${post.title} — ${shown.label || "the tee"}`} />
            </div>
            {pics.length > 1 && (
              <div className="wl-thumbs" role="group" aria-label="The tee’s sides">
                {pics.map((p, i) => (
                  <button type="button" key={p.side} className={i === at ? "on" : ""} aria-pressed={i === at} aria-label={p.label} onClick={() => setSide(i)}>
                    <img src={imageUrl(p.url, 200)} alt="" />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="wl-info">
            <h1>{post.title}</h1>
            {post.about && <p className="wl-about">{post.about}</p>}
            {post.tags.length > 0 && (
              <div className="wl-tags">
                {post.tags.map((t) => (
                  <Link key={t} to={wallAddress({ tag: t })}>
                    #{t}
                  </Link>
                ))}
              </div>
            )}
            <div className="wl-person">
              <Link className="who" to={makerPath(maker.id)}>
                <Avatar by={maker} size={44} />
                <span>
                  <b>{maker.name}</b>
                  <small>
                    {shortCount(maker.followers)} follower{maker.followers === 1 ? "" : "s"}
                    {post.at ? ` · ${timeAgo(post.at)}` : ""}
                  </small>
                </span>
              </Link>
              {!maker.you && (
                <button type="button" className={`wl-btn small${maker.followed ? "" : " dark"}`} onClick={follow} disabled={busy === "follow"} aria-pressed={maker.followed}>
                  {maker.followed ? "Following" : "Follow"}
                </button>
              )}
            </div>
            {post.mine && post.tee && (
              <p className="wl-note" role="status">
                {post.carts > 0 || post.orders > 0
                  ? `Added to ${post.carts} cart${post.carts === 1 ? "" : "s"} · ${post.orders} tee${post.orders === 1 ? "" : "s"} ordered. We email you on every order, and the first time each person adds it to their cart.`
                  : "We email you when someone adds your tee to their cart or orders it."}
                {/* (7 Dec 2026) the 4K print files: asked for when it is ordered, sent on My Wall */}
                {filesNote(post.files) && (
                  <>
                    {" "}
                    {filesNote(post.files)}
                    {post.files.asked && (
                      <>
                        {" "}
                        <Link to={`${MY_WALL}?files=${post.id}`}>Send {post.files.waiting.length === 1 ? "it" : "them"} now</Link>
                      </>
                    )}
                  </>
                )}
              </p>
            )}
            {onWall && shop?.open && (
              <section className="wl-buy" aria-label="Order this tee">
                <div className="wl-buy-head">
                  <PriceTag price={shop.price} was={shop.comparePrice} size={22} />
                  <small>
                    {shop.garment.label} · <i className="wl-dot" style={{ background: shop.colour.hex }} /> {shop.colour.name}
                  </small>
                </div>
                <div className="wl-sizes" role="group" aria-label="Sizes and quantities">
                  {sizes.map((size) => {
                    const row = chartRow(size);
                    const n = qtys[size] || 0;
                    return (
                      <div key={size} className={`wl-size${n > 0 ? " on" : ""}`}>
                        <b>{size}</b>
                        <small>{row?.chest ? `chest ${row.chest}″${row.length ? ` · length ${row.length}″` : ""}` : ""}</small>
                        <span className="wl-qty">
                          <button type="button" aria-label={`One less ${size}`} onClick={() => setQty(size, n - 1)} disabled={!n}>
                            −
                          </button>
                          <span aria-live="polite">{n}</span>
                          <button type="button" aria-label={`One more ${size}`} onClick={() => setQty(size, n + 1)}>
                            +
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="wl-row">
                  <button type="button" className="wl-btn dark" onClick={() => order("cart")} disabled={Boolean(busy)}>
                    {busy === "cart" ? "Adding…" : "Add to cart"}
                  </button>
                  <button type="button" className="wl-btn gold" onClick={() => order("buy")} disabled={Boolean(busy)}>
                    {busy === "buy" ? "One moment…" : `Buy now${pieces ? ` · ${pieces}` : ""}`}
                  </button>
                </div>
                {msg && (
                  <p className={msg.bad ? "wl-err" : "wl-ok"} role={msg.bad ? "alert" : "status"}>
                    {msg.text} {!msg.bad && <Link to="/cart">See your cart →</Link>}
                  </p>
                )}
                <p className="wl-fine" style={{ margin: 0 }}>
                  You get this tee exactly as shown — made and printed for you by IDENTEE. The design can’t be changed; pick your sizes.
                </p>
              </section>
            )}
            {onWall && shop && !shop.open && <p className="wl-note">This tee can’t be ordered just now.</p>}
            {onWall && (
              <>
                <div className="wl-cta">
                  <div className="wl-row">
                    <button type="button" className="wl-btn" onClick={like} aria-pressed={post.liked} style={post.liked ? { color: "#c62828" } : undefined}>
                      {Icons.heart(post.liked)} {post.likes > 0 ? shortCount(post.likes) : "Like"}
                    </button>
                    <button type="button" className={`wl-btn${post.saved ? " dark" : ""}`} onClick={() => needLogin(() => setSaving(true))}>
                      {Icons.pin(post.saved)} {post.saved ? "Saved" : "Save"}
                    </button>
                    <button type="button" className="wl-btn" onClick={share}>
                      {Icons.share} Share
                    </button>
                  </div>
                </div>
              </>
            )}
            <div className="wl-row" style={{ marginBottom: 6 }}>
              {post.mine ? (
                <button type="button" className="wl-btn small danger" onClick={remove}>
                  Delete my design
                </button>
              ) : (
                onWall && (
                  <button type="button" className="wl-btn small" onClick={() => needLogin(() => setReporting(true))} style={{ flex: "0 0 auto" }}>
                    {Icons.flag} Report
                  </button>
                )
              )}
            </div>
            <Comments post={post} onCount={(n) => set((p) => ({ comments: Math.max(0, p.comments + n) }))} />
          </div>
        </div>
        {data.more?.length > 0 && (
          <>
            <h2 className="wl-h2">More like this</h2>
            <WallGrid items={data.more} onChange={(pid, change) => setData((d) => ({ ...d, more: withPost(d.more, pid, change) }))} />
          </>
        )}
      </div>
      {saving && <SaveSheet post={post} onClose={() => setSaving(false)} onSaved={(saved, saves) => set({ saved, saves })} />}
      {reporting && (
        <Sheet title="Report this design" onClose={() => setReporting(false)}>
          <form onSubmit={sendReport}>
            <div className="wl-field">
              <label htmlFor="wl-reason">What is wrong with it?</label>
              <textarea id="wl-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g. It is someone else’s work, or it is not suitable" />
              <small>Only our team sees your report. {loggedIn() ? "" : "Log in to send it."}</small>
            </div>
            <div className="wl-row">
              <button type="submit" className="wl-btn dark">
                Send report
              </button>
              <button type="button" className="wl-btn" onClick={() => setReporting(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Sheet>
      )}
    </div>
  );
}
