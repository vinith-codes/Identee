// IDENTEE Wall (4 Dec 2026) — a maker's page: their first name, how many follow them, their designs and public boards.
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { imageUrl } from "../../utils/imageUrl";
import wallService, { wallError } from "../../services/wallService";
import { useWallOpen } from "../../utils/wallOpen";
import { MY_WALL, WALL, boardPath, shortCount, withPost } from "../../wall/wallHelpers";
import { Avatar, Icons, TeamNote, WallClosed, useNeedLogin } from "../../wall/WallBits";
import WallGrid from "../../wall/WallGrid";

export function BoardCards({ boards }) {
  return (
    <div className="wl-boards">
      {boards.map((b) => (
        <Link className="wl-board" key={b.id} to={boardPath(b.id)}>
          <span className="cover">
            {b.cover && <img src={imageUrl(b.cover, 400)} alt="" loading="lazy" />}
            {!b.isPublic && <span className="lock">Only you</span>}
          </span>
          <b>{b.name}</b>
          <small>
            {b.count} design{b.count === 1 ? "" : "s"}
          </small>
        </Link>
      ))}
    </div>
  );
}

// (one maker per address: a new address starts the page afresh)
export default function WallMakerPage() {
  const { id } = useParams();
  return <MakerView key={id} id={id} />;
}

function MakerView({ id }) {
  const { open, known, team } = useWallOpen();
  const needLogin = useNeedLogin();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState("designs");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    Promise.all([wallService.maker(id), wallService.makerPosts(id, 1)])
      .then(([m, p]) => {
        if (!alive) return;
        setData(m);
        setItems(p.items || []);
        setPage(1);
        setPages(p.pages || 1);
      })
      .catch((err) => alive && setError(wallError(err, "That page could not be loaded.")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, open]);
  const more = useCallback(async () => {
    try {
      const p = await wallService.makerPosts(id, page + 1);
      setItems((cur) => [...cur, ...(p.items || []).filter((x) => !cur.some((c) => c.id === x.id))]);
      setPage(page + 1);
      setPages(p.pages || 1);
    } catch (err) {
      toast.error(wallError(err));
    }
  }, [id, page]);

  if (known && !open) return <WallClosed />;
  if (error)
    return (
      <div className="wl">
        <div className="wl-wrap">
          <div className="wl-empty" role="alert">
            <h2>This maker is not on the Wall</h2>
            <p>{error}</p>
            <Link className="wl-btn dark" to={WALL.to}>
              Back to the Wall
            </Link>
          </div>
        </div>
      </div>
    );
  const maker = data?.maker;
  const follow = () =>
    needLogin(async () => {
      if (busy) return;
      setBusy(true);
      try {
        const r = await wallService.follow(maker.id);
        setData((d) => ({ ...d, maker: { ...d.maker, followed: r.followed, followers: r.followers } }));
      } catch (err) {
        toast.error(wallError(err));
      } finally {
        setBusy(false);
      }
    });
  return (
    <div className="wl">
      <div className="wl-wrap">
        {team && <TeamNote />}
        <Link className="wl-back" to={WALL.to}>
          {Icons.back} {WALL.name}
        </Link>
        {!maker ? (
          <div className="wl-skel" style={{ height: 90, marginBottom: 18 }} />
        ) : (
          <div className="wl-profile">
            <Avatar by={maker} size={76} />
            <div style={{ flex: "1 1 200px", minWidth: 0 }}>
              <h1>{maker.name}</h1>
              <div className="wl-counts">
                <span>
                  <b>{shortCount(maker.posts)}</b> design{maker.posts === 1 ? "" : "s"}
                </span>
                <span>
                  <b>{shortCount(maker.followers)}</b> follower{maker.followers === 1 ? "" : "s"}
                </span>
                <span>
                  <b>{shortCount(maker.following)}</b> following
                </span>
              </div>
            </div>
            {maker.you ? (
              <Link className="wl-btn" to={MY_WALL}>
                My Wall
              </Link>
            ) : (
              <button type="button" className={`wl-btn${maker.followed ? "" : " dark"}`} onClick={follow} disabled={busy} aria-pressed={maker.followed}>
                {maker.followed ? "Following" : "Follow"}
              </button>
            )}
          </div>
        )}
        {data?.boards?.length > 0 && (
          <div className="wl-seg" role="tablist" aria-label="What to show">
            <button type="button" role="tab" aria-selected={view === "designs"} className={view === "designs" ? "on" : ""} onClick={() => setView("designs")}>
              Designs
            </button>
            <button type="button" role="tab" aria-selected={view === "boards"} className={view === "boards" ? "on" : ""} onClick={() => setView("boards")}>
              Boards
            </button>
          </div>
        )}
        {view === "boards" ? (
          <BoardCards boards={data.boards} />
        ) : !loading && !items.length ? (
          <div className="wl-empty">
            <h2>No designs yet</h2>
            <p>{maker?.you ? "Post your first design — once it is approved it shows here." : "This maker has no designs on the Wall right now."}</p>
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
    </div>
  );
}
