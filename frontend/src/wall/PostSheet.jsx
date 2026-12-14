// IDENTEE Wall — "Post a tee" (4 Dec 2026). The owner: "the uploaders can only upload the mock t-shirts with their
// designs … they send all the designs needed for printing to us". Two ways:
//   - From My designs: a tee made in Create your IDENTEE (its pictures are the Design Room's).
//   - My own tee pictures: the style and colour, then for the front and/or back a picture of the tee and where it
//     prints. (5 Dec 2026) The sleeves too: ticked, a picture of the sleeve optional.
// (7 Dec 2026, the owner: "dont ask [4K pictures]. Ask only the t-shirt mockup. When any user ordered the t-shirt we'll
// get the 4k picture") No print file is sent with the post: when the tee is ordered, the maker is emailed for its 4K
// print files and sends them on My Wall (FilesSheet). Everyone else sees only the tee's pictures and orders it as it is.
// It then waits for the admin's approval.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { imageUrl } from "../utils/imageUrl";
import wallService, { wallError } from "../services/wallService";
import customizationService from "../services/customizationService";
import garmentTypeService from "../services/garmentTypeService";
import { FOUR_K, LIMITS, MY_WALL, fourKProblem, ownSidesUsed, sizeProblem, tagsFrom, teePostProblem, wallFileProblem } from "./wallHelpers";
import { fitSleevesToStyle } from "../utils/fc2Shop";
import { Sheet } from "./WallBits";

const SIDE_WORDS = { front: "Front", back: "Back", left: "Left sleeve", right: "Right sleeve" };
// the sides a maker's own tee can print on (5 Dec 2026: the sleeves too)
const OWN_SIDES = ["front", "back", "left", "right"];

// a picked file's size in px, read in the browser before it is sent (null: it can't be opened)
const sizeOfFile = (file) =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight, preview: url });
    img.onerror = () => (URL.revokeObjectURL(url), resolve(null));
    img.src = url;
  });

/**
 * One file for the tee, sent as soon as it is picked.
 * kind: "print" (4K, private) | "mockup" (a picture of the tee); check(size) → words when it can't be used;
 * value: { url, width, height, preview }; onChange(value | null)
 */
// noun: what the picture shows ("tee", or "sleeve" for a sleeve's picture)
export function FileBox({ kind, label, hint, value, check, onChange, compact = false, noun = "tee" }) {
  const input = useRef(null);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(null); // 0–1 while sending
  const take = async (file) => {
    if (!file) return;
    setError("");
    const wrong = wallFileProblem(file);
    if (wrong) return setError(wrong);
    const size = await sizeOfFile(file);
    if (!size) return setError("This file is damaged and can’t be opened. Please choose another one.");
    const problem = (kind === "print" ? fourKProblem(size.width, size.height) : sizeProblem(size.width, size.height)) || check?.(size) || "";
    if (problem) {
      URL.revokeObjectURL(size.preview);
      return setError(problem);
    }
    setSent(0);
    try {
      const r = await wallService.sendFile(file, kind, setSent);
      onChange({ url: r.url, width: r.width, height: r.height, preview: size.preview, name: file.name, alpha: r.alpha });
    } catch (err) {
      URL.revokeObjectURL(size.preview);
      setError(wallError(err, "The file could not be sent. Please try again."));
    } finally {
      setSent(null);
    }
  };
  return (
    <div className={`wl-file${compact ? " compact" : ""}`}>
      {label && <span className="wl-label">{label}</span>}
      {value ? (
        <div className="wl-file-done">
          <img src={value.preview || imageUrl(value.url, 240)} alt="" />
          <span>
            <b>{kind === "print" ? "4K print file ✓" : `${noun === "sleeve" ? "Sleeve" : "Tee"} picture ✓`}</b>
            <small>
              {value.width} × {value.height} px{kind === "print" && value.alpha === false ? " · no see-through background" : ""}
            </small>
          </span>
          <button type="button" className="wl-btn small" onClick={() => (setError(""), onChange(null))}>
            Change
          </button>
        </div>
      ) : (
        <button type="button" className="wl-drop small" onClick={() => input.current?.click()} disabled={sent !== null}>
          {sent !== null ? (
            <>
              <b>Sending… {Math.round(sent * 100)}%</b>
              <span className="wl-bar2" aria-hidden="true">
                <i style={{ width: `${Math.round(sent * 100)}%` }} />
              </span>
            </>
          ) : (
            <>
              <b>{kind === "print" ? "Choose the 4K print file" : `Choose a picture of the ${noun}`}</b>
              {hint && <small>{hint}</small>}
            </>
          )}
        </button>
      )}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => (take(e.target.files?.[0]), (e.target.value = ""))} />
      {error && (
        <p className="wl-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/* ---------- from My designs ---------- */
function FromDesign({ startId, design, setDesign }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    customizationService
      .listMyDesigns()
      .then((all) => alive && setList((Array.isArray(all) ? all : []).filter((d) => (d.mockups?.front || d.mockups?.back) && !d.playerCount)))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, []);
  const pick = async (id) => {
    if (busy) return;
    setBusy(id);
    setError("");
    try {
      const d = await wallService.checkDesign(id);
      setDesign(d);
    } catch (err) {
      setError(wallError(err, "That design could not be opened."));
    } finally {
      setBusy("");
    }
  };
  const started = useRef(false);
  useEffect(() => {
    if (startId && !started.current) {
      started.current = true;
      pick(startId);
    }
  }, [startId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (design)
    return (
      <div className="wl-tee-check">
        <div className="wl-row" style={{ alignItems: "center", marginBottom: 10 }}>
          <b style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{design.name || "My design"}</b>
          <button type="button" className="wl-btn small" onClick={() => setDesign(null)}>
            Choose another
          </button>
        </div>
        <div className="wl-sides" aria-label="The tee’s pictures — what everyone sees">
          {["front", "back", "left", "right"]
            .filter((s) => design.mockups?.[s])
            .map((s) => (
              <figure key={s}>
                <img src={imageUrl(design.mockups[s], 300)} alt={`${SIDE_WORDS[s]} of the tee`} />
                <figcaption>{SIDE_WORDS[s]}</figcaption>
              </figure>
            ))}
        </div>
        {design.posted && (
          <p className="wl-note" role="status">
            You already posted this design. <Link to={`/wall/d/${design.posted.id}`}>See it</Link>
          </p>
        )}
        <p className="wl-label" style={{ margin: "14px 0 6px" }}>
          Pictures on the tee
        </p>
        {design.pictures.length === 0 && <p className="wl-fine">This tee has only words — they print sharp at any size, so nothing more is needed.</p>}
        {design.pictures.map((p) => (
          <div className="wl-print-row" key={p.index}>
            <img src={imageUrl(p.url, 160)} alt="" />
            <div>
              <b>
                {SIDE_WORDS[p.side] || "Picture"}
                {p.place ? ` · ${p.place}` : ""}
              </b>
              <small>
                {p.width ? `${p.width} × ${p.height} px` : "size unknown"} · {p.fourK ? "4K ✓ — nothing more needed" : `under 4K — when someone orders this tee, we’ll ask you for this picture at ${FOUR_K} px or more`}
              </small>
            </div>
          </div>
        ))}
        {design.words > 0 && design.pictures.length > 0 && <p className="wl-fine">Words on the tee print sharp at any size — nothing to send for them.</p>}
      </div>
    );
  return (
    <>
      {error && (
        <p className="wl-err" role="alert">
          {error}
        </p>
      )}
      {list === null ? (
        <div className="wl-skel" style={{ height: 110, marginBottom: 14 }} />
      ) : list.length ? (
        <div className="wl-mine tees" style={{ marginBottom: 14 }} role="listbox" aria-label="My designs">
          {list.map((d) => (
            <button type="button" key={d._id} role="option" aria-selected={false} aria-label={d.name || "My design"} onClick={() => pick(d._id)} disabled={Boolean(busy)}>
              <img src={imageUrl(d.mockups.front || d.mockups.back, 240)} alt="" loading="lazy" />
              <span>{busy === d._id ? "Opening…" : d.name || "My design"}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="wl-fine">
          You have no saved tees yet. Make one in <Link to="/customize/oversized-tee">Create your IDENTEE</Link> and save it — or choose “My own tee pictures”.
        </p>
      )}
    </>
  );
}

/* ---------- the maker's own tee ---------- */
function FromOwn({ garment, setGarment, colour, setColour, sides, setSides }) {
  const [garments, setGarments] = useState(null);
  const [positions, setPositions] = useState([]);
  useEffect(() => {
    let alive = true;
    garmentTypeService
      .getGarmentTypes()
      .then((all) => {
        if (!alive) return;
        const list = (Array.isArray(all) ? all : []).filter((g) => g?.key && g.isActive !== false && !g.comingSoon && (g.colors || []).some((c) => !c.shopOnly));
        setGarments(list);
        if (!garment && list.length) setGarment(list.find((g) => g.key === "oversized-tee")?.key || list[0].key);
      })
      .catch(() => alive && setGarments([]));
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!garment) return undefined;
    let alive = true;
    customizationService
      .getPrintPositions(garment)
      .then((r) => {
        if (!alive) return;
        const list = Array.isArray(r?.positions) ? r.positions : [];
        setPositions(list);
        // (14 Dec 2026) changing the tee style cleared a ticked sleeve's print place, and a sleeve with one place has
        // no picker, so posting stopped at "Choose where the left sleeve print goes." with nothing to choose. Now the
        // new style's only sleeve place is filled in (and a sleeve this style can't print on is unticked).
        setSides((cur) => fitSleevesToStyle(cur, list));
      })
      .catch(() => alive && setPositions([]));
    return () => {
      alive = false;
    };
  }, [garment, setSides]); // (setSides: the sheet's own state setter, it never changes)
  const g = (garments || []).find((x) => x.key === garment);
  const colours = (g?.colors || []).filter((c) => !c.shopOnly);
  const setSide = (side, change) => setSides((cur) => ({ ...cur, [side]: { ...(cur[side] || {}), ...change } }));
  if (garments === null) return <div className="wl-skel" style={{ height: 120, marginBottom: 14 }} />;
  return (
    <>
      <div className="wl-field">
        <label htmlFor="wl-garment">Tee style</label>
        <select
          id="wl-garment"
          value={garment}
          onChange={(e) => {
            setGarment(e.target.value);
            setColour("");
            setSides((cur) => Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, { ...v, position: "" }])));
          }}
        >
          {garments.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
            </option>
          ))}
        </select>
      </div>
      <div className="wl-field">
        <span className="wl-label">Tee colour{colour ? `: ${colours.find((c) => c.slug === colour)?.name || ""}` : ""}</span>
        <div className="wl-colours" role="radiogroup" aria-label="Tee colour">
          {colours.map((c) => (
            <button type="button" key={c.slug} role="radio" aria-checked={colour === c.slug} aria-label={c.name} title={c.name} className={colour === c.slug ? "on" : ""} style={{ background: c.hex }} onClick={() => setColour(c.slug)} />
          ))}
        </div>
      </div>
      {OWN_SIDES.map((side) => {
        const s = sides[side] || {};
        const places = positions.filter((p) => p.side === side);
        const sleeve = side === "left" || side === "right";
        if (sleeve && !places.length) return null; // (a style with no sleeve print areas)
        const placeBox = (
          <div className="wl-field" style={{ marginBottom: 0 }}>
            <label htmlFor={`wl-place-${side}`}>Where it prints</label>
            <select id={`wl-place-${side}`} value={s.position || ""} onChange={(e) => setSide(side, { position: e.target.value })}>
              <option value="">Choose a place…</option>
              {places.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                  {p.cmBySize?.M ? ` — up to ${p.cmBySize.M[0]} × ${p.cmBySize.M[1]} cm` : ""}
                </option>
              ))}
            </select>
          </div>
        );
        // (7 Dec 2026) a sleeve is ticked when it has a print; its one print area is picked for the maker
        if (sleeve)
          return (
            <fieldset className="wl-side" key={side}>
              <legend>
                {SIDE_WORDS[side]} <small>(optional)</small>
              </legend>
              <label className="wl-check" style={{ margin: 0 }}>
                <input type="checkbox" checked={Boolean(s.on)} onChange={(e) => setSide(side, e.target.checked ? { on: true, position: s.position || (places.length === 1 ? places[0].key : "") } : { on: false, position: "", mockup: "", mockupFile: null })} />
                <span>This tee has a print on the {side} sleeve</span>
              </label>
              {s.on && (
                <>
                  <div className="wl-side-files one">
                    <FileBox kind="mockup" noun="sleeve" label="Picture of the sleeve" hint="Optional · shown with the tee’s pictures" value={s.mockupFile || null} onChange={(v) => setSide(side, { mockup: v?.url || "", mockupFile: v })} />
                  </div>
                  {places.length > 1 ? placeBox : <p className="wl-fine" style={{ margin: "6px 0 0" }}>Prints on the {places[0].label.toLowerCase()}{places[0].cmBySize?.M ? `, up to ${places[0].cmBySize.M[0]} × ${places[0].cmBySize.M[1]} cm` : ""}.</p>}
                </>
              )}
            </fieldset>
          );
        return (
          <fieldset className="wl-side" key={side}>
            <legend>
              {SIDE_WORDS[side]} {side !== "front" ? <small>(optional)</small> : null}
            </legend>
            <div className="wl-side-files one">
              <FileBox kind="mockup" noun="tee" label="Picture of the tee" hint="What everyone sees" value={s.mockupFile || null} onChange={(v) => setSide(side, { mockup: v?.url || "", mockupFile: v })} />
            </div>
            {placeBox}
          </fieldset>
        );
      })}
    </>
  );
}

/**
 * @param startDesign a My designs design to start with (My designs → "Post to the Wall")
 */
export default function PostSheet({ onClose, onPosted, startDesign = "" }) {
  const [from, setFrom] = useState("design"); // "design" | "own"
  const [design, setDesign] = useState(null);
  const [garment, setGarment] = useState("");
  const [colour, setColour] = useState("");
  const [sides, setSides] = useState({});
  const [title, setTitle] = useState("");
  const [about, setAbout] = useState("");
  const [tags, setTags] = useState("");
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  // a picked My designs tee: its name is the title until the maker types one
  const pickDesign = (d) => {
    setDesign(d);
    if (d?.name && !title.trim()) setTitle(String(d.name).slice(0, LIMITS.title));
  };

  const missing = teePostProblem({ from, design, garment, colour, sides, title, agree });
  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (missing) return setError(missing);
    setBusy(true);
    setError("");
    try {
      const common = { title: title.trim(), about: about.trim(), tags: tagsFrom(tags), agree };
      const body =
        from === "design"
          ? { ...common, from, design: design.id }
          : { ...common, from, garmentType: garment, color: colour, sides: ownSidesUsed(sides).map(([side, s]) => ({ side, mockup: s.mockup || "", position: s.position || "" })) };
      const r = await wallService.create(body);
      setDone(r.post);
      onPosted?.(r.post);
    } catch (err) {
      setError(wallError(err, "Your tee could not be posted. Please try again."));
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
          <b>“{done.title}”</b> is with our team. Once it is approved it shows on the Wall, and anyone can order it. We email you when someone adds it to their cart or orders it{done.files?.waiting?.length ? " — and when it is ordered, we ask you for its 4K print file" + (done.files.waiting.length === 1 ? "" : "s") + ", which you send on My Wall" : ""}. You can follow it under My Wall.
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
  const swap = (to) => {
    setFrom(to);
    setError("");
  };
  return (
    <Sheet title="Post a tee" onClose={onClose} wide>
      <form onSubmit={send} noValidate>
        <p className="wl-fine" style={{ marginTop: 0 }}>
          Post the pictures of your tee — that is all for now. Everyone sees only the tee’s pictures and can order it exactly as it is. When someone orders it, we email you for its 4K print file.
        </p>
        <div className="wl-seg" role="group" aria-label="What you are posting">
          <button type="button" className={from === "design" ? "on" : ""} onClick={() => swap("design")} aria-pressed={from === "design"}>
            From My designs
          </button>
          <button type="button" className={from === "own" ? "on" : ""} onClick={() => swap("own")} aria-pressed={from === "own"}>
            My own tee pictures
          </button>
        </div>

        {from === "design" ? (
          <FromDesign startId={startDesign} design={design} setDesign={pickDesign} />
        ) : (
          <FromOwn garment={garment} setGarment={setGarment} colour={colour} setColour={setColour} sides={sides} setSides={setSides} />
        )}

        <div className="wl-field" style={{ marginTop: 14 }}>
          <label htmlFor="wl-title">Title</label>
          <input id="wl-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.title} placeholder="e.g. Roaring tiger, neon green" autoComplete="off" />
        </div>
        <div className="wl-field">
          <label htmlFor="wl-about">About it (optional)</label>
          <textarea id="wl-about" value={about} onChange={(e) => setAbout(e.target.value)} maxLength={LIMITS.about} placeholder="A line about the design" />
        </div>
        <div className="wl-field">
          <label htmlFor="wl-tags">Tags (optional)</label>
          <input id="wl-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="christmas, team tees, tiger" autoComplete="off" />
          <small>{tagList.length ? `People find it under: ${tagList.map((t) => `#${t}`).join("  ")}` : `Up to ${LIMITS.tags}, with commas between them.`}</small>
        </div>
        <label className="wl-check">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>This is my own design. Anyone on IDENTEE can order this tee exactly as it is. When it is ordered, I will send its 4K print file within 2 days.</span>
        </label>
        {error && (
          <p className="wl-err" role="alert">
            {error}
          </p>
        )}
        <div className="wl-row">
          <button type="submit" className="wl-btn gold" disabled={busy}>
            {busy ? "Posting…" : "Post it"}
          </button>
          <button type="button" className="wl-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
        <p className="wl-fine" style={{ marginBottom: 0 }}>
          Our team looks at every tee before it shows on the Wall. We email you when someone adds it to their cart or orders it (we never say who). Your print files go only to the IDENTEE team.
        </p>
      </form>
    </Sheet>
  );
}
