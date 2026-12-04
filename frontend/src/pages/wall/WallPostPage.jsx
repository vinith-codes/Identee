// IDENTEE Wall (4 Dec 2026) — one design: the picture big, its maker (with Follow), Like, Save, "Put this on my tee",
// the comments, and more designs like it.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { imageUrl } from "../../utils/imageUrl";
import wallService, { wallError } from "../../services/wallService";
import garmentTypeService from "../../services/garmentTypeService";
import { useWallOpen } from "../../utils/wallOpen";
import { LIMITS, MY_WALL, WALL, makerPath, shortCount, timeAgo, wallAddress, withPost } from "../../wall/wallHelpers";
import { Avatar, Icons, Sheet, TeamNote, WallClosed, loggedIn, useNeedLogin } from "../../wall/WallBits";
import WallGrid from "../../wall/WallGrid";
import SaveSheet from "../../wall/SaveSheet";

const BACKS = [
  { key: "", label: "Grey", colour: "#d9d3c5" },
  { key: "light", label: "White tee", colour: "#f6f3ec" },
  { key: "dark", label: "Black tee", colour: "#1b1917" },
];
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
  const [back, setBack] = useState("");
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
      .then((r) => alive && setData(r))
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
  // "Put this on my tee": the Design Room opens on a new tee with this picture ready to place (DesignRoomPage reads
  // location.state.picture). Log in first, so the design can be saved and ordered.
  const makeTee = () =>
    needLogin(async () => {
      if (busy) return;
      setBusy("make");
      try {
        const [made, garments] = await Promise.all([wallService.make(post.id), garmentTypeService.getGarmentTypes().catch(() => [])]);
        const list = Array.isArray(garments) ? garments : [];
        const garment = list.find((g) => g?.key === "oversized-tee") || list.find((g) => g?.key) || { key: "oversized-tee" };
        navigate(`/customize/${garment.key}?new=1`, { state: { picture: { ...made.picture, by: maker.name } } });
      } catch (err) {
        toast.error(wallError(err, "The Design Room could not be opened. Please try again."));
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
          <div className={`wl-stage ${back}`}>
            <img src={imageUrl(post.image, 1200)} alt={post.title} width={post.width || undefined} height={post.height || undefined} />
            <div className="wl-backs" role="group" aria-label="Try it on a colour">
              {BACKS.map((b) => (
                <button type="button" key={b.key} className={back === b.key ? "on" : ""} style={{ background: b.colour }} aria-label={b.label} aria-pressed={back === b.key} title={b.label} onClick={() => setBack(b.key)} />
              ))}
            </div>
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
            {onWall && (
              <>
                <div className="wl-cta">
                  <button type="button" className="wl-btn gold" onClick={makeTee} disabled={busy === "make"}>
                    {Icons.tee} {busy === "make" ? "Opening the Design Room…" : "Put this on my tee"}
                  </button>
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
                <p className="wl-fine">Opens the Design Room with this design on a new tee. You choose the colour, size and where it goes.</p>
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
