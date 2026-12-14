// Admin → Storefront → IDENTEE Wall (4 Dec 2026)
// (4 Dec 2026, later) The Wall shows only TEES: each card shows the tee's pictures (what customers see), its style and
// colour, and the 4K print files the maker sent (only the team sees those — check them before approving). An older
// picture post is shown to nobody; it can only be deleted.
// A design a customer posts is shown to everyone only after it is approved here. Five lists: designs waiting, on the
// Wall, not approved; comments (they wait too); and what customers reported. The team sees who posted (name and
// contact) — customers only ever see a first name.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "react-toastify";
import { THEME as theme } from "../../../theme/theme";
import { imageUrl } from "../../../utils/imageUrl";
import { fetchPublicSettings } from "../../../redux/slices/publicSettingsSlice";
import wallService, { wallError } from "../../../services/wallService";
import { addNew, nextPageFor } from "../../../utils/fbModerationPages";

const TABS = [
  { key: "waiting", label: "Waiting", count: "waiting", hint: "New tees from customers. Check the tee pictures (and any 4K print files already in), then approve. Nobody else sees them until you approve them. The oldest is first." },
  { key: "approved", label: "On the Wall", count: "approved", hint: "Designs everyone can see. Take one down if it should not be there." },
  { key: "rejected", label: "Not approved", count: "rejected", hint: "Designs you said no to. Only the customer who posted one sees it, with your reason." },
  { key: "comments", label: "Comments", count: "comments", hint: "A comment shows under a design only after you approve it." },
  { key: "reports", label: "Reported", count: "reports", hint: "Designs and comments customers flagged. Take it down, or clear the report if nothing is wrong." },
];
// (said to the customer — plain and kind)
const REASONS = ["The picture is too small or blurry to print well.", "This looks like someone else’s design, not your own.", "It is not suitable for the IDENTEE Wall.", "It shows private details (a phone number, an address or a face without permission)."];

const SIDE_WORDS = { front: "Front", back: "Back", left: "Left sleeve", right: "Right sleeve" };
const placeName = (key) => String(key || "").replace(/^spot-\d+$/, "free place").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
const fmt = (d) => (d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const btn = (kind = "light", small = false) => ({
  minHeight: small ? 32 : 38,
  padding: small ? "0 12px" : "0 16px",
  borderRadius: 999,
  border: kind === "light" ? `1.5px solid ${theme.ink}` : kind === "danger" ? `1.5px solid ${theme.danger}` : "none",
  background: kind === "dark" ? theme.ink : "#fff",
  color: kind === "dark" ? "#F0D585" : kind === "danger" ? theme.danger : theme.ink,
  fontWeight: 600,
  fontSize: small ? 12.5 : 13,
  cursor: "pointer",
  fontFamily: theme.fontBody,
});
const card = { minWidth: 0, background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 14, boxShadow: theme.shadow, overflow: "hidden" };
const muted = { fontSize: 12.5, color: theme.textMuted, lineHeight: 1.45 };
const field = { width: "100%", boxSizing: "border-box", border: `1px solid ${theme.borderLight}`, borderRadius: 10, padding: "8px 10px", fontSize: 13, fontFamily: theme.fontBody, color: theme.text, background: "#fff" };

// behind a picture: a middle tone, so pale and dark designs both show; the big view is on grey squares
const SHOW_BACK = "#D9D3C5";
const CHECKS = "repeating-conic-gradient(#c9c4b8 0% 25%, #efece4 0% 50%) 50% / 28px 28px";

const Who = ({ by }) => (
  <div style={muted}>
    <b style={{ color: theme.text }}>{by.name || by.shown}</b>
    {by.contact ? ` · ${by.contact}` : ""}
    <br />
    Customers see: “{by.shown}”
  </div>
);

// "Why not?" — the reason the customer reads. Used for "Don't approve" and "Take it down".
function ReasonBox({ title, busy, onSend, onCancel }) {
  const [reason, setReason] = useState("");
  return (
    <div style={{ display: "grid", gap: 8, padding: 10, background: "#FBF8F1", border: `1px solid ${theme.border}`, borderRadius: 10 }}>
      <b style={{ fontSize: 13 }}>{title}</b>
      <span style={muted}>The customer reads this, so say it kindly.</span>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {REASONS.map((r) => (
          <button type="button" key={r} style={{ ...btn("light", true), minHeight: 28, fontWeight: 500, borderWidth: 1, textAlign: "left", height: "auto", padding: "5px 10px", borderRadius: 10, background: reason === r ? "#F4E8C2" : "#fff" }} onClick={() => setReason(r)}>
            {r}
          </button>
        ))}
      </div>
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={200} placeholder="Or write your own reason" aria-label="The reason" style={{ ...field, resize: "vertical" }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" style={{ ...btn("dark", true), opacity: reason.trim().length < 3 || busy ? 0.5 : 1 }} disabled={reason.trim().length < 3 || busy} onClick={() => onSend(reason.trim())}>
          {busy ? "Saving…" : "Send it"}
        </button>
        <button type="button" style={btn("light", true)} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// One design, with what can be done to it in its state.
function PostCard({ post: given, onGone, onBig }) {
  const [post, setPost] = useState(given); // (7 Dec 2026: changes when the maker is asked for the print files)
  const [ask, setAsk] = useState(""); // "" | "reason" | "delete"
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  // (7 Dec 2026) the 4K print files come from the maker after the first order: ask (again) by email
  const askFiles = async () => {
    if (asking) return;
    setAsking(true);
    try {
      const r = await wallService.adminAskFiles(post.id);
      if (r.post) setPost(r.post);
      toast[r.sent ? "success" : "info"](r.message || "Asked.");
    } catch (err) {
      toast.error(wallError(err, "The maker could not be asked. Please try again."));
    } finally {
      setAsking(false);
    }
  };
  const owed = (post.prints || []).filter((p) => p.wait);
  const run = async (work, done) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      toast.success(done);
      onGone(post.id);
    } catch (err) {
      toast.error(wallError(err, "That didn’t save. Please try again."));
      setBusy(false);
    }
  };
  const shape = post.width && post.height ? `${post.width} / ${Math.min(post.height, post.width * 1.5)}` : "1 / 1";
  return (
    <article style={card}>
      <button type="button" onClick={() => onBig(post)} aria-label={`See “${post.title}” big`} style={{ display: "block", width: "100%", padding: 0, border: 0, background: SHOW_BACK, cursor: "zoom-in", aspectRatio: shape }}>
        <img src={imageUrl(post.image, 600)} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
      </button>
      <div style={{ padding: "12px 14px 14px", display: "grid", gap: 8 }}>
        <div>
          <b style={{ fontSize: 15, overflowWrap: "anywhere" }}>{post.title}</b>
          {post.about && <div style={{ fontSize: 13, marginTop: 3, overflowWrap: "anywhere" }}>{post.about}</div>}
          {post.tags.length > 0 && <div style={{ ...muted, marginTop: 3 }}>{post.tags.map((t) => `#${t}`).join("  ")}</div>}
        </div>
        <Who by={post.by} />
        {post.kind !== "tee" ? (
          <div style={{ fontSize: 12.5, background: "#FBF3DF", border: `1px solid ${theme.border}`, borderRadius: 8, padding: "6px 9px" }}>
            <b>Older picture post.</b> The Wall now shows only tees, so nobody sees this one. Delete it.
          </div>
        ) : (
          <>
            {post.sides.length > 1 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} aria-label="The tee's pictures">
                {post.sides.map((s) => (
                  <button type="button" key={s.side} onClick={() => onBig({ ...post, image: s.url, title: `${post.title} — ${s.label}` })} title={`${s.label} — see it big`} style={{ width: 54, padding: 0, border: `1px solid ${theme.border}`, borderRadius: 8, overflow: "hidden", background: SHOW_BACK, cursor: "zoom-in" }}>
                    <img src={imageUrl(s.url, 120)} alt={s.label} style={{ width: "100%", aspectRatio: "4 / 5", objectFit: "cover", display: "block" }} />
                  </button>
                ))}
              </div>
            )}
            <div style={muted}>
              <b style={{ color: theme.text, textTransform: "capitalize" }}>{(post.garmentType || "").replace(/-/g, " ")}</b> · <span style={{ textTransform: "capitalize" }}>{(post.color || "").replace(/-/g, " ")}</span> · {post.from === "own" ? "the maker's own tee pictures" : "made in Create your IDENTEE"}
            </div>
            <div style={{ display: "grid", gap: 4, padding: "8px 10px", borderRadius: 10, background: "#FBF8F1", border: `1px solid ${theme.border}` }}>
              <b style={{ fontSize: 12.5 }}>Print files (only the team sees these)</b>
              {post.prints.length === 0 && <span style={muted}>Words only — nothing to print from a picture.</span>}
              {post.prints.map((p, i) => {
                const where = [SIDE_WORDS[p.side] || p.side, p.place || placeName(p.position)].filter((w, i, all) => i === 0 || w.toLowerCase() !== all[0].toLowerCase()).join(" · ");
                // (7 Dec 2026) not sent yet: the maker sends it after the first order
                if (p.wait)
                  return (
                    <div key={i} style={{ ...muted, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ color: "#8A5A00", fontWeight: 700 }}>4K to come</span>
                      {/* (a sleeve's one place has the sleeve's own name: said once) */}
                      <span>
                        {where} · {p.wait === "bigger" ? `${p.width} × ${p.height} px on the tee — the maker sends it bigger` : "the maker sends it"}
                      </span>
                      {p.pic && (
                        <a href={imageUrl(p.pic)} target="_blank" rel="noreferrer" style={{ color: theme.goldDeep || "#8A6F2E", fontWeight: 700 }}>
                          Open
                        </a>
                      )}
                    </div>
                  );
                return (
                  <div key={i} style={{ ...muted, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ color: Math.max(p.width, p.height) >= 3840 ? "#1f6b33" : theme.danger, fontWeight: 700 }}>{Math.max(p.width, p.height) >= 3840 ? "4K ✓" : "not 4K"}</span>
                    <span>
                      {where} · {p.width} × {p.height} px · {p.sent ? "sent by the maker" : "the design's own picture"}
                    </span>
                    <a href={imageUrl(p.url)} target="_blank" rel="noreferrer" style={{ color: theme.goldDeep || "#8A6F2E", fontWeight: 700 }}>
                      Open
                    </a>
                  </div>
                );
              })}
              {owed.length > 0 && (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 2, paddingTop: 6, borderTop: `1px solid ${theme.border}` }}>
                  <span style={{ ...muted, flex: "1 1 180px" }}>
                    {post.filesAskedAt ? (
                      <>
                        <b style={{ color: "#8A5A00" }}>Waiting for the maker.</b> Asked {fmt(post.filesAskedAt)}
                        {post.filesAsks > 1 ? ` · ${post.filesAsks} emails` : ""}.
                      </>
                    ) : (
                      "We ask the maker for the 4K file" + (owed.length === 1 ? "" : "s") + " by email when the tee is first ordered."
                    )}
                  </span>
                  {post.status !== "rejected" && (
                    <button type="button" style={btn("light", true)} disabled={asking} onClick={askFiles}>
                      {asking ? "Asking…" : post.filesAskedAt ? "Ask the maker again" : "Ask the maker now"}
                    </button>
                  )}
                </div>
              )}
              {!owed.length && post.filesInAt && <span style={{ ...muted, color: "#1f6b33" }}>All print files came in {fmt(post.filesInAt)}.</span>}
            </div>
          </>
        )}
        <div style={muted}>
          Posted {fmt(post.postedAt)}
          {post.status === "approved" && (
            <>
              <br />
              {post.likes} like{post.likes === 1 ? "" : "s"} · {post.saves} save{post.saves === 1 ? "" : "s"} · {post.comments} comment{post.comments === 1 ? "" : "s"}
              {post.kind === "tee" ? ` · in ${post.carts} cart${post.carts === 1 ? "" : "s"} · ${post.orders} tee${post.orders === 1 ? "" : "s"} ordered` : ""}
            </>
          )}
        </div>
        {post.status === "rejected" && post.reason && (
          <div style={{ fontSize: 12.5, background: theme.dangerBg, border: `1px solid ${theme.dangerBorder}`, borderRadius: 8, padding: "6px 9px" }}>
            <b>Your reason:</b> {post.reason}
          </div>
        )}
        {ask === "reason" ? (
          <ReasonBox title={post.status === "approved" ? "Why is it coming down?" : "Why not?"} busy={busy} onCancel={() => setAsk("")} onSend={(reason) => run(() => wallService.adminCheckPost(post.id, "reject", reason), post.status === "approved" ? "Taken down. The customer can see why." : "Not approved. The customer can see why.")} />
        ) : ask === "delete" ? (
          <div style={{ display: "grid", gap: 8, padding: 10, background: theme.dangerBg, border: `1px solid ${theme.dangerBorder}`, borderRadius: 10 }}>
            <span style={{ fontSize: 13 }}>Delete this design for good, with its likes, saves and comments? This can’t be undone.</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" style={btn("danger", true)} disabled={busy} onClick={() => run(() => wallService.adminRemovePost(post.id), "Deleted.")}>
                {busy ? "Deleting…" : "Yes, delete it"}
              </button>
              <button type="button" style={btn("light", true)} onClick={() => setAsk("")}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {post.status !== "approved" && post.kind === "tee" && (
              <button type="button" style={btn("dark", true)} disabled={busy} onClick={() => run(() => wallService.adminCheckPost(post.id, "approve"), "Approved. It is on the Wall now.")}>
                {busy ? "Saving…" : "Approve"}
              </button>
            )}
            {post.status !== "rejected" && post.kind === "tee" && (
              <button type="button" style={btn("light", true)} onClick={() => setAsk("reason")}>
                {post.status === "approved" ? "Take it down" : "Don’t approve"}
              </button>
            )}
            <button type="button" style={{ ...btn("light", true), border: "none", color: theme.danger, padding: "0 6px" }} onClick={() => setAsk("delete")}>
              Delete
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

// (14 Dec 2026) One moderation list (designs or comments in one state) with a "Show more" that doesn't skip any:
// "Show more" used page numbers, so designs approved on page 1 made page 2 start too far on, and the comments had no
// "Show more" at all (only the first 30). The next request now starts where the shown list ends
// (utils/fbModerationPages.js), and when the shown list is emptied while more are waiting, the next ones come in.
function useModerationList(load, perPage, failText) {
  const [items, setItems] = useState(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const itemsRef = useRef(null);
  const totalRef = useRef(0);
  const moreRef = useRef(false);
  const setBoth = (list, count) => {
    itemsRef.current = list;
    totalRef.current = count;
    setItems(list);
    setTotal(count);
  };
  useEffect(() => {
    let alive = true;
    load(1)
      .then((r) => alive && setBoth(r.items || [], Number(r.total) || (r.items || []).length))
      .catch((err) => alive && setError(wallError(err, failText)));
    return () => {
      alive = false;
    };
  }, [load, failText]);
  const loadMore = (base = itemsRef.current || []) => {
    if (moreRef.current) return;
    moreRef.current = true;
    setMore(true);
    const ask = (page, tries) =>
      load(page).then((r) => {
        const fresh = (r.items || []).filter((x) => !base.some((c) => c.id === x.id));
        // nothing new on that page (the list moved under us): one page further
        if (!fresh.length && tries > 0 && page < (r.pages || 1)) return ask(page + 1, tries - 1);
        setBoth(addNew(itemsRef.current, r.items), Number(r.total) || 0);
      });
    ask(nextPageFor(base.length, perPage), 1)
      .catch((err) => toast.error(wallError(err)))
      .finally(() => {
        moreRef.current = false;
        setMore(false);
      });
  };
  const drop = (id) => {
    const left = (itemsRef.current || []).filter((x) => x.id !== id);
    if (left.length === (itemsRef.current || []).length) return;
    const now = Math.max(0, totalRef.current - 1);
    setBoth(left, now);
    if (!left.length && now > 0) loadMore(left);
  };
  return { items, error, more, hasMore: Boolean(items) && items.length < total, loadMore: () => loadMore(), drop };
}

// the shown list was emptied while more are waiting: the next ones are coming (or a button if that failed)
function NextOnes({ more, loadMore }) {
  return more ? (
    <div style={{ color: theme.textMuted }}>Loading the next ones…</div>
  ) : (
    <div>
      <button type="button" style={btn()} onClick={loadMore}>
        Show the next ones
      </button>
    </div>
  );
}
function ShowMore({ more, loadMore }) {
  return (
    <div>
      <button type="button" style={btn()} onClick={loadMore} disabled={more}>
        {more ? "Loading…" : "Show more"}
      </button>
    </div>
  );
}

// The designs in one state (it starts afresh for each state: `key`).
function PostList({ status, onChanged, onBig }) {
  const load = useCallback((page) => wallService.adminPosts(status, page), [status]);
  const { items, error, more, hasMore, loadMore, drop } = useModerationList(load, 24, "The list couldn’t be loaded.");
  const gone = (id) => {
    drop(id);
    onChanged();
  };
  if (error) return <div style={{ color: theme.danger }}>{error}</div>;
  if (items === null) return <div style={{ color: theme.textMuted }}>Loading…</div>;
  if (!items.length && (more || hasMore)) return <NextOnes more={more} loadMore={loadMore} />;
  if (!items.length) return <div style={{ ...card, padding: "16px 18px", color: theme.textMuted }}>{status === "waiting" ? "Nothing is waiting. You’re all caught up." : status === "approved" ? "No designs are on the Wall yet." : "Nothing here."}</div>;
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))", gap: 16, alignItems: "start" }}>
        {items.map((p) => (
          <PostCard key={p.id} post={p} onGone={gone} onBig={onBig} />
        ))}
      </div>
      {hasMore && <ShowMore more={more} loadMore={loadMore} />}
    </>
  );
}

const STATE_WORDS = { waiting: "Waiting", approved: "Showing", rejected: "Not approved" };

// Comments: waiting ones first; the others can be looked at and changed too.
function CommentList({ onChanged, onBig }) {
  const [status, setStatus] = useState("waiting");
  return (
    <>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="group" aria-label="Which comments">
        {["waiting", "approved", "rejected"].map((s) => (
          <button type="button" key={s} aria-pressed={status === s} style={{ ...btn(status === s ? "dark" : "light", true) }} onClick={() => setStatus(s)}>
            {STATE_WORDS[s]}
          </button>
        ))}
      </div>
      <CommentRows key={status} status={status} onChanged={onChanged} onBig={onBig} />
    </>
  );
}
function CommentRows({ status, onChanged, onBig }) {
  // (14 Dec 2026) only the first 30 were ever shown: now "Show more", and the next ones come in when these are done
  const load = useCallback((page) => wallService.adminComments(status, page), [status]);
  const { items, error, more, hasMore, loadMore, drop } = useModerationList(load, 30, "The comments couldn’t be loaded.");
  const [busy, setBusy] = useState("");
  const check = async (c, action) => {
    if (busy) return;
    setBusy(c.id);
    try {
      await wallService.adminCheckComment(c.id, action);
      toast.success(action === "approve" ? "Approved. It shows under the design now." : "Hidden.");
      drop(c.id);
      onChanged();
    } catch (err) {
      toast.error(wallError(err, "That didn’t save. Please try again."));
    } finally {
      setBusy("");
    }
  };
  if (error) return <div style={{ color: theme.danger }}>{error}</div>;
  if (items === null) return <div style={{ color: theme.textMuted }}>Loading…</div>;
  if (!items.length && (more || hasMore)) return <NextOnes more={more} loadMore={loadMore} />;
  if (!items.length) return <div style={{ ...card, padding: "16px 18px", color: theme.textMuted }}>{status === "waiting" ? "No comments are waiting." : "Nothing here."}</div>;
  const rows = items.map((c) => (
    <div key={c.id} style={{ ...card, padding: "12px 14px", display: "grid", gridTemplateColumns: "64px minmax(0, 1fr)", gap: 12 }}>
      {c.post ? (
        <button type="button" onClick={() => onBig(c.post)} aria-label={`See “${c.post.title}” big`} style={{ width: 64, height: 64, padding: 0, border: 0, borderRadius: 8, overflow: "hidden", background: SHOW_BACK, cursor: "zoom-in" }}>
          <img src={imageUrl(c.post.image, 200)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </button>
      ) : (
        <div style={{ width: 64, height: 64, borderRadius: 8, background: "#F1ECE1" }} />
      )}
      <div style={{ minWidth: 0, display: "grid", gap: 6 }}>
        <div style={{ fontSize: 14, lineHeight: 1.45, overflowWrap: "anywhere" }}>“{c.text}”</div>
        <div style={muted}>
          <b style={{ color: theme.text }}>{c.by.name || c.by.shown}</b>
          {c.by.contact ? ` · ${c.by.contact}` : ""} · {fmt(c.at)}
          {c.post ? ` · on “${c.post.title}”` : " · its design is gone"}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {status !== "approved" && (
            <button type="button" style={btn("dark", true)} disabled={busy === c.id} onClick={() => check(c, "approve")}>
              Approve
            </button>
          )}
          {status !== "rejected" && (
            <button type="button" style={btn("light", true)} disabled={busy === c.id} onClick={() => check(c, "reject")}>
              {status === "approved" ? "Hide it" : "Don’t approve"}
            </button>
          )}
        </div>
      </div>
    </div>
  ));
  return (
    <>
      {rows}
      {hasMore && <ShowMore more={more} loadMore={loadMore} />}
    </>
  );
}

// What customers flagged: each design or comment once, with how many flagged it and why.
function ReportList({ onChanged, onBig }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [asking, setAsking] = useState("");
  useEffect(() => {
    let alive = true;
    wallService
      .adminReports()
      .then((r) => alive && setItems(Array.isArray(r) ? r : []))
      .catch((err) => alive && setError(wallError(err, "The reports couldn’t be loaded.")));
    return () => {
      alive = false;
    };
  }, []);
  const run = async (r, work, done) => {
    if (busy) return;
    setBusy(r.key);
    try {
      await work();
      toast.success(done);
      setItems((cur) => cur.filter((x) => x.key !== r.key));
      setAsking("");
      onChanged();
    } catch (err) {
      toast.error(wallError(err, "That didn’t save. Please try again."));
    } finally {
      setBusy("");
    }
  };
  if (error) return <div style={{ color: theme.danger }}>{error}</div>;
  if (items === null) return <div style={{ color: theme.textMuted }}>Loading…</div>;
  if (!items.length) return <div style={{ ...card, padding: "16px 18px", color: theme.textMuted }}>Nothing has been reported.</div>;
  return items.map((r) => (
    <div key={r.key} style={{ ...card, padding: "12px 14px", display: "grid", gridTemplateColumns: "96px minmax(0, 1fr)", gap: 14 }}>
      <button type="button" onClick={() => onBig(r.post)} aria-label={`See “${r.post.title}” big`} style={{ width: 96, height: 96, padding: 0, border: 0, borderRadius: 10, overflow: "hidden", background: SHOW_BACK, cursor: "zoom-in" }}>
        <img src={imageUrl(r.post.image, 240)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </button>
      <div style={{ minWidth: 0, display: "grid", gap: 6 }}>
        <div style={{ fontSize: 12, color: theme.danger, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".06em" }}>
          {r.comment ? "A comment" : "A design"} · reported by {r.count} {r.count === 1 ? "person" : "people"}
        </div>
        {r.comment ? (
          <>
            <div style={{ fontSize: 14, overflowWrap: "anywhere" }}>“{r.comment.text}”</div>
            <div style={muted}>
              by <b style={{ color: theme.text }}>{r.comment.by.name || r.comment.by.shown}</b>
              {r.comment.by.contact ? ` · ${r.comment.by.contact}` : ""} · on “{r.post.title}”
            </div>
          </>
        ) : (
          <>
            <b style={{ fontSize: 15, overflowWrap: "anywhere" }}>{r.post.title}</b>
            <div style={muted}>
              by <b style={{ color: theme.text }}>{r.post.by.name || r.post.by.shown}</b>
              {r.post.by.contact ? ` · ${r.post.by.contact}` : ""} · {STATE_WORDS[r.post.status] || r.post.status}
            </div>
          </>
        )}
        {r.reasons.length > 0 && (
          <div style={{ fontSize: 13 }}>
            <b>Why:</b> {r.reasons.map((x) => `“${x}”`).join(" · ")}
          </div>
        )}
        {asking === r.key ? (
          <ReasonBox title="Why is it coming down?" busy={busy === r.key} onCancel={() => setAsking("")} onSend={(reason) => run(r, () => wallService.adminCheckPost(r.post.id, "reject", reason), "Taken down. The customer can see why.")} />
        ) : (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {r.comment ? (
              <button type="button" style={btn("dark", true)} disabled={busy === r.key} onClick={() => run(r, () => wallService.adminCheckComment(r.comment.id, "reject"), "The comment is hidden.")}>
                Hide the comment
              </button>
            ) : (
              <button type="button" style={btn("dark", true)} disabled={busy === r.key} onClick={() => setAsking(r.key)}>
                Take the design down
              </button>
            )}
            <button type="button" style={btn("light", true)} disabled={busy === r.key} onClick={() => run(r, () => wallService.adminClearReport(r.post.id, r.comment?.id), "Cleared. It stays as it is.")}>
              Nothing wrong — clear
            </button>
          </div>
        )}
      </div>
    </div>
  ));
}

export default function WallModerationPage() {
  const dispatch = useDispatch();
  const { values = {}, isLoaded } = useSelector((s) => s.publicSettings);
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "waiting";
  const [counts, setCounts] = useState(null);
  const [big, setBig] = useState(null);
  const loadCounts = useCallback(() => {
    wallService.adminCounts().then(setCounts).catch(() => {});
  }, []);
  useEffect(() => {
    loadCounts();
    if (!isLoaded) dispatch(fetchPublicSettings());
  }, [loadCounts, dispatch, isLoaded]);
  useEffect(() => {
    if (!big) return undefined;
    const onKey = (e) => e.key === "Escape" && setBig(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [big]);
  const on = values["general.wallOpen"] === true;
  const here = TABS.find((t) => t.key === tab);

  return (
    <div style={{ display: "grid", gap: 16, fontFamily: theme.fontBody, color: theme.text }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 22, fontFamily: theme.fontDisplay }}>IDENTEE Wall</h1>
        <p style={{ margin: "6px 0 0", fontSize: 13.5, color: theme.textMuted, maxWidth: 760 }}>
          Customers post the tees they designed here, like a pin board — only the tee’s pictures. Others can like them, save them to boards, follow the maker, comment, and order a tee exactly as it is in their sizes. When a tee is first ordered, its maker is emailed for the 4K print files (the order’s print files wait for them). Every tee and every comment waits for your OK first.
        </p>
      </div>
      {isLoaded && (
        <div style={{ ...card, padding: "10px 14px", fontSize: 13.5, background: on ? "#EFF7EC" : "#FFF6DC", borderColor: on ? "#BFDDB5" : theme.borderLight, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ flex: "1 1 260px" }}>
            {on ? (
              <>
                <b>The Wall is open.</b> Customers can see it in the menu and post designs.
              </>
            ) : (
              <>
                <b>The Wall is hidden from customers.</b> You can still post and approve designs to fill it first (use “Test as a customer”). When it looks good, switch it on.
              </>
            )}
          </span>
          <Link to="/admin/settings" style={{ ...btn("light", true), display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            {on ? "Settings" : "Switch it on in Settings"}
          </Link>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="tablist" aria-label="IDENTEE Wall lists">
        {TABS.map((t) => {
          const n = counts?.[t.count] || 0;
          const urgent = n > 0 && ["waiting", "comments", "reports"].includes(t.key);
          return (
            <button type="button" key={t.key} role="tab" aria-selected={tab === t.key} style={{ ...btn(tab === t.key ? "dark" : "light"), display: "inline-flex", alignItems: "center", gap: 8 }} onClick={() => setParams(t.key === "waiting" ? {} : { tab: t.key })}>
              {t.label}
              {counts && (
                <span style={{ minWidth: 20, padding: "1px 6px", borderRadius: 999, fontSize: 12, textAlign: "center", background: urgent ? theme.danger : tab === t.key ? "rgba(255,255,255,.18)" : "#F1ECE1", color: urgent ? "#fff" : "inherit" }}>
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p style={{ margin: 0, fontSize: 13, color: theme.textMuted }}>{here.hint}</p>

      {tab === "comments" ? <CommentList onChanged={loadCounts} onBig={setBig} /> : tab === "reports" ? <ReportList onChanged={loadCounts} onBig={setBig} /> : <PostList key={tab} status={tab} onChanged={loadCounts} onBig={setBig} />}

      {big && (
        <div role="dialog" aria-modal="true" aria-label={big.title} onClick={() => setBig(null)} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(20,17,16,.82)", display: "grid", placeItems: "center", padding: 20, cursor: "zoom-out" }}>
          <img src={imageUrl(big.image, 1600)} alt={big.title} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 8, background: CHECKS }} />
          <button type="button" aria-label="Close" onClick={() => setBig(null)} style={{ position: "fixed", top: 14, right: 14, width: 40, height: 40, borderRadius: 999, border: "none", background: "#fff", fontSize: 18, cursor: "pointer" }}>
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
