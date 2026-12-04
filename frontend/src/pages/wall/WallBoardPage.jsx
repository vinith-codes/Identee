// IDENTEE Wall (4 Dec 2026) — one board: the designs saved on it. Its owner can rename it, hide it or remove it.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import wallService, { wallError } from "../../services/wallService";
import { useWallOpen } from "../../utils/wallOpen";
import { LIMITS, MY_WALL, WALL, makerPath, withPost } from "../../wall/wallHelpers";
import { Icons, Sheet, TeamNote, WallClosed } from "../../wall/WallBits";
import WallGrid from "../../wall/WallGrid";

// (one board per address: a new address starts the page afresh)
export default function WallBoardPage() {
  const { id } = useParams();
  return <BoardView key={id} id={id} />;
}

function BoardView({ id }) {
  const { open, known, team } = useWallOpen();
  const navigate = useNavigate();
  const [board, setBoard] = useState(null);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [isPublic, setPublic] = useState(true);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    wallService
      .board(id, 1)
      .then((r) => {
        if (!alive) return;
        setBoard(r.board);
        setItems(r.items || []);
        setPage(1);
        setPages(r.pages || 1);
      })
      .catch((err) => alive && setError(wallError(err, "That board could not be loaded.")))
      .finally(() => alive && setLoading(false));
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
            <h2>This board is not here</h2>
            <p>It was removed, or its owner keeps it private.</p>
            <Link className="wl-btn dark" to={WALL.to}>
              Back to the Wall
            </Link>
          </div>
        </div>
      </div>
    );
  const more = async () => {
    try {
      const r = await wallService.board(id, page + 1);
      setItems((cur) => [...cur, ...(r.items || []).filter((x) => !cur.some((c) => c.id === x.id))]);
      setPage(page + 1);
      setPages(r.pages || 1);
    } catch (err) {
      toast.error(wallError(err));
    }
  };
  const save = async (e) => {
    e.preventDefault();
    try {
      const b = await wallService.updateBoard(id, { name: name.trim(), isPublic });
      setBoard((cur) => ({ ...cur, ...b }));
      setEditing(false);
      toast.success("Board saved");
    } catch (err) {
      toast.error(wallError(err));
    }
  };
  const remove = async () => {
    if (!window.confirm(`Remove the board “${board.name}”? The designs on it stay on the Wall.`)) return;
    try {
      await wallService.removeBoard(id);
      toast.success("Board removed");
      navigate(`${MY_WALL}?view=boards`);
    } catch (err) {
      toast.error(wallError(err));
    }
  };
  return (
    <div className="wl">
      <div className="wl-wrap">
        {team && <TeamNote />}
        <Link className="wl-back" to={board?.mine ? `${MY_WALL}?view=boards` : WALL.to}>
          {Icons.back} {board?.mine ? "My boards" : WALL.name}
        </Link>
        <header className="wl-head">
          <div>
            <p className="wl-eyebrow">Board{board && !board.isPublic ? " · only you" : ""}</p>
            <h1 className="wl-title">{board?.name || "…"}</h1>
            {board && (
              <p className="wl-sub">
                {board.count} design{board.count === 1 ? "" : "s"}
                {!board.mine && (
                  <>
                    {" "}
                    · by <Link to={makerPath(board.by.id)} style={{ fontWeight: 700 }}>{board.by.name}</Link>
                  </>
                )}
              </p>
            )}
          </div>
          {board?.mine && (
            <div className="wl-actions">
              <button type="button" className="wl-btn" onClick={() => (setName(board.name), setPublic(board.isPublic), setEditing(true))}>
                Edit
              </button>
              <button type="button" className="wl-btn danger" onClick={remove}>
                Remove
              </button>
            </div>
          )}
        </header>
        {!loading && !items.length ? (
          <div className="wl-empty">
            <h2>Nothing saved here yet</h2>
            <p>Tap Save on any design to add it to this board.</p>
            <Link className="wl-btn dark" to={WALL.to}>
              Browse the Wall
            </Link>
          </div>
        ) : (
          <>
            <WallGrid items={items} loading={loading} onChange={(pid, change) => setItems((cur) => withPost(cur, pid, change))} />
            {page < pages && (
              <div className="wl-more">
                <button type="button" className="wl-btn" onClick={more}>
                  Show more
                </button>
              </div>
            )}
          </>
        )}
      </div>
      {editing && (
        <Sheet title="Edit board" onClose={() => setEditing(false)}>
          <form onSubmit={save}>
            <div className="wl-field">
              <label htmlFor="wl-board-name">Name</label>
              <input id="wl-board-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.boardName} autoComplete="off" />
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
                Save
              </button>
              <button type="button" className="wl-btn" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Sheet>
      )}
    </div>
  );
}
