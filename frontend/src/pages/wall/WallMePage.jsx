// IDENTEE Wall (4 Dec 2026) — "My Wall": the customer's own designs with their state (waiting, on the Wall, not approved
// and why), and their boards. (7 Dec 2026) A tee that was ordered and still needs its 4K print files shows first, with
// "Send the print files" (the maker's email links here: ?files=<tee>).
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import wallService, { wallError } from "../../services/wallService";
import { useWallOpen } from "../../utils/wallOpen";
import { imageUrl } from "../../utils/imageUrl";
import { LIMITS, WALL, filesNote, makerPath, withPost } from "../../wall/wallHelpers";
import { Icons, Sheet, TeamNote, WallClosed, loggedIn } from "../../wall/WallBits";
import WallGrid from "../../wall/WallGrid";
import PostSheet from "../../wall/PostSheet";
import FilesSheet from "../../wall/FilesSheet";
import { BoardCards } from "./WallMakerPage";

export default function WallMePage() {
  const { open, known, team } = useWallOpen();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "boards" ? "boards" : "designs";
  const [posts, setPosts] = useState(null);
  const [boards, setBoards] = useState(null);
  const [posting, setPosting] = useState(false);
  const [making, setMaking] = useState(false);
  const [name, setName] = useState("");
  const [isPublic, setPublic] = useState(true);
  const me = loggedIn();
  // the tee whose print files are being sent (the email's link opens it straight away)
  const filesFor = params.get("files") || "";
  const [thanked, setThanked] = useState(""); // the tee whose last print file was just handed in (its Thank you stays open)
  const openFiles = (id) => setParams((cur) => { const p = new URLSearchParams(cur); p.set("files", id); return p; }, { replace: true });
  const closeFiles = () => setParams((cur) => { const p = new URLSearchParams(cur); p.delete("files"); return p; }, { replace: true });

  useEffect(() => {
    if (!open) return;
    wallService.mine().then((r) => setPosts(Array.isArray(r) ? r : [])).catch((err) => (setPosts([]), toast.error(wallError(err))));
    wallService.boards().then((r) => setBoards(Array.isArray(r) ? r : [])).catch(() => setBoards([]));
  }, [open]);

  if (known && !open) return <WallClosed />;
  const createBoard = async (e) => {
    e.preventDefault();
    try {
      const b = await wallService.createBoard(name.trim(), isPublic);
      setBoards((cur) => [b, ...(cur || [])]);
      setMaking(false);
      setName("");
      toast.success(`Board “${b.name}” is ready`);
    } catch (err) {
      toast.error(wallError(err));
    }
  };
  const waiting = (posts || []).filter((p) => p.status === "waiting").length;
  const owed = (posts || []).filter((p) => p.files?.asked && p.files.waiting?.length);
  const filesPost = filesFor ? (posts || []).find((p) => p.id === filesFor) : null;
  const refused = (posts || []).filter((p) => p.status === "rejected");
  return (
    <div className="wl">
      <div className="wl-wrap">
        {team && <TeamNote />}
        <Link className="wl-back" to={WALL.to}>
          {Icons.back} {WALL.name}
        </Link>
        <header className="wl-head">
          <div>
            <p className="wl-eyebrow">My Wall</p>
            <h1 className="wl-title">Your designs and boards</h1>
            {me?._id && (
              <p className="wl-sub">
                Others see you as <Link to={makerPath(me._id)} style={{ fontWeight: 700, textDecoration: "underline" }}>your maker page</Link> shows.
              </p>
            )}
          </div>
          <div className="wl-actions">
            <button type="button" className="wl-btn gold" onClick={() => setPosting(true)}>
              {Icons.plus} Post a tee
            </button>
            <button type="button" className="wl-btn" onClick={() => setMaking(true)}>
              New board
            </button>
          </div>
        </header>
        <div className="wl-seg" role="tablist" aria-label="What to show">
          <button type="button" role="tab" aria-selected={view === "designs"} className={view === "designs" ? "on" : ""} onClick={() => setParams({}, { replace: true })}>
            My designs{posts ? ` (${posts.length})` : ""}
          </button>
          <button type="button" role="tab" aria-selected={view === "boards"} className={view === "boards" ? "on" : ""} onClick={() => setParams({ view: "boards" }, { replace: true })}>
            My boards{boards ? ` (${boards.length})` : ""}
          </button>
        </div>
        {view === "designs" ? (
          <>
            {owed.map((p) => (
              <div className="wl-owe" key={p.id} role="status">
                <img src={imageUrl(p.image, 200)} alt="" />
                <span>
                  <b>“{p.title}”</b> — {filesNote(p.files)}
                </span>
                <button type="button" className="wl-btn dark" onClick={() => openFiles(p.id)}>
                  Send the print file{p.files.waiting.length === 1 ? "" : "s"}
                </button>
              </div>
            ))}
            {filesFor && posts && !filesPost && <p className="wl-note">That tee is not one of yours here. Sign in with the account you posted it from.</p>}
            {filesPost && !filesPost.files?.waiting?.length && thanked !== filesPost.id && (
              <p className="wl-note">
                <b>“{filesPost.title}”</b> has all its print files. Thank you!
              </p>
            )}
            {waiting > 0 && (
              <p className="wl-note">
                {waiting} design{waiting === 1 ? " is" : "s are"} waiting for our team’s approval. {waiting === 1 ? "It shows" : "They show"} on the Wall once approved.
              </p>
            )}
            {refused.map((p) => (
              <p className="wl-note" key={p.id}>
                <b>“{p.title}”</b> was not approved{p.reason ? `: ${p.reason}` : "."}
              </p>
            ))}
            {posts && !posts.length ? (
              <div className="wl-empty">
                <h2>You haven’t posted a design yet</h2>
                <p>Post a tee you designed — once our team approves it, everyone can see it, save it and order it. We email you when someone adds it to their cart or orders it.</p>
                <button type="button" className="wl-btn gold" onClick={() => setPosting(true)}>
                  {Icons.plus} Post a tee
                </button>
              </div>
            ) : (
              <WallGrid items={posts || []} loading={posts === null} showState onChange={(id, change) => setPosts((cur) => withPost(cur, id, change))} />
            )}
          </>
        ) : boards && !boards.length ? (
          <div className="wl-empty">
            <h2>No boards yet</h2>
            <p>A board is your own collection. Tap Save on any design to start one, or make one now.</p>
            <button type="button" className="wl-btn dark" onClick={() => setMaking(true)}>
              New board
            </button>
          </div>
        ) : boards === null ? (
          <div className="wl-skel" style={{ height: 160 }} />
        ) : (
          <BoardCards boards={boards} />
        )}
      </div>
      {filesPost && (filesPost.files?.waiting?.length > 0 || thanked === filesPost.id) && (
        <FilesSheet
          post={filesPost}
          onClose={() => (setThanked(""), closeFiles())}
          onSent={(p) => {
            if (!p.files?.waiting?.length) setThanked(p.id);
            setPosts((cur) => withPost(cur, p.id, p));
          }}
        />
      )}
      {posting && <PostSheet onClose={() => setPosting(false)} onPosted={(p) => setPosts((cur) => [p, ...(cur || [])])} />}
      {making && (
        <Sheet title="New board" onClose={() => setMaking(false)}>
          <form onSubmit={createBoard}>
            <div className="wl-field">
              <label htmlFor="wl-me-board">Name</label>
              <input id="wl-me-board" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.boardName} placeholder="e.g. Christmas ideas" autoComplete="off" />
            </div>
            <div className="wl-seg" role="group" aria-label="Who can see this board">
              <button type="button" className={isPublic ? "on" : ""} onClick={() => setPublic(true)} aria-pressed={isPublic}>
                Everyone
              </button>
              <button type="button" className={!isPublic ? "on" : ""} onClick={() => setPublic(false)} aria-pressed={!isPublic}>
                Only me
              </button>
            </div>
            <div className="wl-row">
              <button type="submit" className="wl-btn dark" disabled={name.trim().length < 2}>
                Create
              </button>
              <button type="button" className="wl-btn" onClick={() => setMaking(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Sheet>
      )}
    </div>
  );
}
