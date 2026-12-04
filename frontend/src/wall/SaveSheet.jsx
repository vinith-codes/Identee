// IDENTEE Wall (4 Dec 2026) — "Save": the customer's own boards, a tap puts the design on one or takes it off; a new
// board is made on the spot.
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { imageUrl } from "../utils/imageUrl";
import wallService, { wallError } from "../services/wallService";
import { LIMITS } from "./wallHelpers";
import { Sheet } from "./WallBits";

export default function SaveSheet({ post, onClose, onSaved }) {
  const [boards, setBoards] = useState(null);
  const [name, setName] = useState("");
  const [isPublic, setPublic] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    wallService
      .boards(post.id)
      .then((list) => alive && setBoards(list))
      .catch((err) => alive && (setBoards([]), setError(wallError(err, "Your boards could not be loaded."))));
    return () => {
      alive = false;
    };
  }, [post.id]);
  // told to the page: is it on any board now, and how many saves it has
  const tell = (list, saves) => onSaved?.(list.some((b) => b.has), saves);
  const toggle = async (b) => {
    if (busy) return;
    setBusy(b.id);
    setError("");
    try {
      if (b.has) {
        const r = await wallService.unsave(post.id, b.id);
        const next = boards.map((x) => (x.id === b.id ? { ...x, has: false, count: Math.max(0, x.count - 1) } : x));
        setBoards(next);
        tell(next, r.saves);
      } else {
        const r = await wallService.save(post.id, { board: b.id });
        const next = boards.map((x) => (x.id === b.id ? { ...r.board, has: true } : x));
        setBoards(next);
        tell(next, r.saves);
        toast.success(`Saved to ${b.name}`);
      }
    } catch (err) {
      setError(wallError(err));
    } finally {
      setBusy("");
    }
  };
  const create = async (e) => {
    e.preventDefault();
    if (busy || name.trim().length < 2) return;
    setBusy("new");
    setError("");
    try {
      const r = await wallService.save(post.id, { name: name.trim(), isPublic });
      const next = [{ ...r.board, has: true }, ...(boards || []).filter((x) => x.id !== r.board.id)];
      setBoards(next);
      tell(next, r.saves);
      setName("");
      toast.success(`Saved to ${r.board.name}`);
    } catch (err) {
      setError(wallError(err));
    } finally {
      setBusy("");
    }
  };
  return (
    <Sheet title="Save to a board" onClose={onClose}>
      {error && <p className="wl-err" role="alert">{error}</p>}
      {boards === null ? (
        <div className="wl-skel" style={{ height: 70 }} />
      ) : (
        boards.map((b) => (
          <button type="button" key={b.id} className={`wl-pick${b.has ? " on" : ""}`} onClick={() => toggle(b)} disabled={busy === b.id} aria-pressed={b.has}>
            <span className="cover">{b.cover && <img src={imageUrl(b.cover, 240)} alt="" />}</span>
            <span>
              <b>{b.name}</b>
              <small>
                {b.count} design{b.count === 1 ? "" : "s"} · {b.isPublic ? "Public" : "Only you"}
              </small>
            </span>
            <span className="tick">{b.has ? "✓" : ""}</span>
          </button>
        ))
      )}
      {boards && !boards.length && <p className="wl-fine">You have no boards yet. Make your first one below — a board is your own collection, like “Christmas ideas” or “Team tees”.</p>}
      <form onSubmit={create} style={{ marginTop: 14 }}>
        <div className="wl-field">
          <label htmlFor="wl-new-board">New board</label>
          <input id="wl-new-board" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.boardName} placeholder="Name it, e.g. Christmas ideas" autoComplete="off" />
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
          <button type="submit" className="wl-btn dark" disabled={busy === "new" || name.trim().length < 2}>
            {busy === "new" ? "Saving…" : "Create and save"}
          </button>
          <button type="button" className="wl-btn" onClick={onClose}>
            Done
          </button>
        </div>
      </form>
    </Sheet>
  );
}
