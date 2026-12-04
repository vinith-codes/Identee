// IDENTEE Wall (4 Dec 2026) — "Post a design": a picture from the phone or one of the customer's own pictures (the
// ones they made or brought in the Design Room), a title, tags, and the tick that others may put it on a tee. It then
// waits for the admin's approval.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { imageUrl } from "../utils/imageUrl";
import wallService, { wallError } from "../services/wallService";
import myPicturesService from "../services/myPicturesService";
import { LIMITS, MY_WALL, fileProblem, postProblem, sizeProblem, tagsFrom } from "./wallHelpers";
import { Sheet } from "./WallBits";

export default function PostSheet({ onClose, onPosted }) {
  const [from, setFrom] = useState("file"); // "file" | "mine"
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [mine, setMine] = useState(null);
  const [picked, setPicked] = useState(null);
  const [title, setTitle] = useState("");
  const [about, setAbout] = useState("");
  const [tags, setTags] = useState("");
  const [agree, setAgree] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [done, setDone] = useState(null);
  const input = useRef(null);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  useEffect(() => {
    if (from !== "mine" || mine) return undefined;
    let alive = true;
    myPicturesService
      .list()
      .then((list) => alive && setMine(Array.isArray(list) ? list : []))
      .catch(() => alive && setMine([]));
    return () => {
      alive = false;
    };
  }, [from, mine]);

  const take = (f) => {
    setError("");
    const wrong = fileProblem(f);
    if (wrong) return setError(wrong);
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const small = sizeProblem(img.naturalWidth, img.naturalHeight);
      if (small) {
        URL.revokeObjectURL(url);
        return setError(small);
      }
      setFile(f);
      setPreview(url);
      if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, LIMITS.title));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("This picture file is damaged and can’t be opened. Please choose another one.");
    };
    img.src = url;
  };
  const hasPicture = from === "file" ? Boolean(file) : Boolean(picked);
  const missing = postProblem({ hasPicture, title, agree });
  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (missing) return setError(missing);
    setBusy(true);
    setError("");
    try {
      const r = await wallService.create({ ...(from === "file" ? { file } : { url: picked.url }), title: title.trim(), about: about.trim(), tags: tagsFrom(tags), agree }, setSent);
      setDone(r.post);
      onPosted?.(r.post);
    } catch (err) {
      setError(wallError(err, "Your design could not be posted. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <Sheet title="Sent for approval" onClose={onClose}>
        <div className="wl-preview" style={{ marginBottom: 14 }}>
          <img src={imageUrl(done.image, 800)} alt="" />
        </div>
        <p className="wl-about">
          <b>“{done.title}”</b> is with our team. Once it is approved it shows on the Wall for everyone. You can follow it under My Wall.
        </p>
        <div className="wl-row">
          <Link className="wl-btn dark" to={MY_WALL} onClick={onClose}>
            See My Wall
          </Link>
          <button type="button" className="wl-btn" onClick={onClose}>
            Done
          </button>
        </div>
      </Sheet>
    );

  const tagList = tagsFrom(tags);
  return (
    <Sheet title="Post a design" onClose={onClose} wide>
      <form onSubmit={send} noValidate>
        <div className="wl-seg" role="group" aria-label="Where the picture comes from">
          <button type="button" className={from === "file" ? "on" : ""} onClick={() => (setFrom("file"), setError(""))} aria-pressed={from === "file"}>
            From my device
          </button>
          <button type="button" className={from === "mine" ? "on" : ""} onClick={() => (setFrom("mine"), setError(""))} aria-pressed={from === "mine"}>
            From My pictures
          </button>
        </div>

        {from === "file" &&
          (preview ? (
            <div className="wl-preview" style={{ marginBottom: 14 }}>
              <img src={preview} alt="Your design" />
              <button type="button" className="wl-btn small" onClick={() => (setFile(null), setPreview(""))}>
                Change
              </button>
            </div>
          ) : (
            <div
              className={`wl-drop${over ? " over" : ""}`}
              style={{ marginBottom: 14 }}
              role="button"
              tabIndex={0}
              onClick={() => input.current?.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), input.current?.click())}
              onDragOver={(e) => (e.preventDefault(), setOver(true))}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => (e.preventDefault(), setOver(false), take(e.dataTransfer.files?.[0]))}
            >
              <b>Choose a picture</b>
              <small>
                PNG, JPG or WebP · at least {LIMITS.minSidePx} px · up to {LIMITS.fileMb} MB
              </small>
            </div>
          ))}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden onChange={(e) => (take(e.target.files?.[0]), (e.target.value = ""))} />

        {from === "mine" &&
          (mine === null ? (
            <div className="wl-skel" style={{ height: 96, marginBottom: 14 }} />
          ) : mine.length ? (
            <div className="wl-mine" style={{ marginBottom: 14 }} role="listbox" aria-label="My pictures">
              {mine.map((p) => (
                <button type="button" key={p.id} className={picked?.id === p.id ? "on" : ""} role="option" aria-selected={picked?.id === p.id} aria-label={p.about || "Picture"} onClick={() => (setPicked(p), setError(""), !title.trim() && p.about && setTitle(String(p.about).slice(0, LIMITS.title)))}>
                  <img src={imageUrl(p.url, 240)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          ) : (
            <p className="wl-fine">You have no pictures yet. Pictures you make or add in the Design Room show up here — or choose “From my device”.</p>
          ))}

        <div className="wl-field">
          <label htmlFor="wl-title">Title</label>
          <input id="wl-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.title} placeholder="e.g. Roaring tiger, neon green" autoComplete="off" />
        </div>
        <div className="wl-field">
          <label htmlFor="wl-about">About it (optional)</label>
          <textarea id="wl-about" value={about} onChange={(e) => setAbout(e.target.value)} maxLength={LIMITS.about} placeholder="A line about the design, or where it looks best on a tee" />
        </div>
        <div className="wl-field">
          <label htmlFor="wl-tags">Tags (optional)</label>
          <input id="wl-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="christmas, team tees, tiger" autoComplete="off" />
          <small>{tagList.length ? `People find it under: ${tagList.map((t) => `#${t}`).join("  ")}` : `Up to ${LIMITS.tags}, with commas between them.`}</small>
        </div>
        <label className="wl-check">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>This is my own design, and I’m happy for anyone on IDENTEE to put it on a tee and order it.</span>
        </label>
        {error && <p className="wl-err" role="alert">{error}</p>}
        {busy && from === "file" && (
          <div className="wl-bar2" aria-hidden="true">
            <i style={{ width: `${Math.round(sent * 100)}%` }} />
          </div>
        )}
        <div className="wl-row">
          <button type="submit" className="wl-btn gold" disabled={busy}>
            {busy ? "Posting…" : "Post it"}
          </button>
          <button type="button" className="wl-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
        <p className="wl-fine" style={{ marginBottom: 0 }}>Our team looks at every design before it shows on the Wall.</p>
      </form>
    </Sheet>
  );
}
