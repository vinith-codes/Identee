// pages/admin/shop/AiPlaces.jsx — Add a tee: "AI: suggest where it prints" (4 Dec 2026)
//
// The owner: "if we upload the designs the AI itself should suggest what are the multiple possible positions the design
// can be kept and from that the admin can select the good t-shirts and make the tees and make live in the shop".
// 1. the website works out, for free, which places each picture fits (studio/shopPlaces.js);
// 2. the AI (one look, about ₹0.2) picks 4–6 different layouts from them, best first, each with a reason;
// 3. each layout is pictured on the first ticked style's hanger photo (free, the same camera as "See it on the tee");
// 4. the admin ticks the good ones (and may rename one or change its places) — Make makes each ticked layout as its own
//    tee, in every ticked style and colour, as drafts for Check and show.
// The state lives in Add a tee (`ai`, reset when a picture changes): { run, busy, error, seen, cost, left, ctx, layouts }.
import { useEffect, useRef, useState } from "react";
import studioService from "../../../services/studioService";
import customizationService from "../../../services/customizationService";
import { buildShopTee, shopSize, styleLabel } from "../../../studio/shopTeeBuilder";
import { layoutName, layoutShort, layoutTee, layoutWords, placeSide, placesFor, placesRequest } from "../../../studio/shopPlaces";
import { imageUrl } from "../../../utils/imageUrl";
import { addRupees } from "../../../utils/fbAdminLow";
import { uploadPicture, why } from "./useTeeMaker";

const BOX_WORD = { front: "Front picture", back: "Back picture", sleeve: "Sleeve picture" };
const SIDE_WORD = { front: "Front", back: "Back", sleeve: "Sleeves" };
let runs = 0;

/** The pictures a layout's card shows: the sides it prints on (the front and the back always, a sleeve side when used). */
const shownSides = (layout, shot) => {
  if (!shot) return [];
  const sides = [["front", "Front"], ["back", "Back"]];
  for (const p of layout.places) if (placeSide(p.spot) === "sleeve") sides.push(p.spot === "right-sleeve" ? ["right", "Right side"] : ["left", "Left side"]);
  return sides.filter(([k]) => shot[k]);
};

export default function AiPlaces({ ai, setAi, style, pics, name, colour, maker, disabled }) {
  const live = useRef(null); // the run still wanted (a new picture or a new ask stops the old one's drawing)
  useEffect(() => {
    live.current = ai?.run ?? null;
  }, [ai]);
  const [editing, setEditing] = useState(null); // a layout id
  const [big, setBig] = useState(null); // { title, pictures: [[url, label]] }

  const has = Boolean(pics.front || pics.back || pics.sleeve);
  const busy = Boolean(ai?.busy);
  const ticked = (ai?.layouts || []).filter((l) => l.on);

  const patch = (run, id, change) => setAi((a) => (a && a.run === run ? { ...a, layouts: a.layouts.map((l) => (l.id === id ? { ...l, ...change } : l)) } : a));
  const shootOne = async (run, layout, ctx) => {
    patch(run, layout.id, { shooting: true, shot: null, problem: "", stale: false });
    try {
      const tee = buildShopTee({ garment: style, catalog: ctx.catalog, maxPrint: ctx.maxPrint, size: ctx.size, ...layoutTee(layout, ctx.up) });
      const shot = await maker.shoot({ garment: style, positions: tee.positions, size: ctx.size, colourHex: colour.hex, colourSlug: colour.slug, elements: tee.elements });
      patch(run, layout.id, { shooting: false, shot, notes: tee.notes, problem: shot ? "" : "The picture couldn’t be taken — press See it on the tee." });
    } catch (err) {
      patch(run, layout.id, { shooting: false, problem: why(err) });
    }
  };

  // "AI: suggest where it prints" (again: the ticked layouts stay, new ones come under them)
  const suggest = async () => {
    if (!style || !has || busy || disabled) return;
    const run = ++runs;
    const keep = ticked.map((l) => ({ ...l }));
    setEditing(null);
    setAi({ run, busy: "Getting the pictures ready…", layouts: keep, left: ai?.left, ctx: ai?.ctx });
    try {
      const up = {};
      for (const box of ["front", "back", "sleeve"]) up[box] = await uploadPicture(pics[box], maker.uploads.current);
      const { positions: catalog, maxPrint } = await customizationService.getPrintPositions(style.key);
      const size = shopSize(style);
      const ctx = { up, catalog, maxPrint, size };
      const left = {};
      for (const box of ["front", "back", "sleeve"]) if (up[box]) left[box] = placesFor(up[box], catalog, size).left;
      const body = placesRequest(up, catalog, size);
      if (!Object.keys(body.choices).length) throw new Error("These pictures are too small to print sharp on any place — use bigger ones (about 2000 px across or more).");
      setAi((a) => (a?.run === run ? { ...a, left, ctx, busy: "The AI is looking at the design…" } : a));
      const r = await studioService.suggestPlaces({ name, ...body });
      const same = (l) => keep.some((k) => layoutWords(k) === layoutWords(l));
      const fresh = (r.layouts || []).filter((l) => !same(l)).map((l, i) => ({ ...l, id: `r${run}-${i}`, on: false, name: null, shot: null, top: i === 0 && !keep.length }));
      if (live.current !== run) return;
      setAi((a) => (a?.run === run ? { ...a, seen: r.seen || "", cost: addRupees(a.cost, r.cost) /* (14 Dec 2026) rounded: it could read "₹0.30000000000000004" */, layouts: [...keep, ...fresh], busy: "Drawing each one on the tee…" } : a));
      for (const l of fresh) {
        if (live.current !== run) return;
        await shootOne(run, l, ctx);
      }
      setAi((a) => (a?.run === run ? { ...a, busy: "" } : a));
    } catch (err) {
      setAi((a) => (a?.run === run ? { ...a, busy: "", error: why(err) } : a));
    }
  };

  const change = (layout, side, value) => {
    const places = layout.places.filter((p) => placeSide(p.spot) !== side);
    if (value) {
      const [picture, spot] = value.split("|");
      places.push({ picture, spot });
    }
    const short = layoutShort(places);
    patch(ai.run, layout.id, { places, shot: null, stale: true, title: short || layout.title, short: short || layout.short, reason: "Changed by you.", top: false });
  };
  // the places one side can have in the editor: each added picture's places on that side
  const optionsFor = (side) => {
    const out = [];
    for (const box of ["front", "back", "sleeve"]) {
      const pic = ai?.ctx?.up?.[box];
      if (!pic) continue;
      for (const f of placesFor(pic, ai.ctx.catalog, ai.ctx.size).fits) if (f.side === side) out.push({ value: `${box}|${f.key}`, label: `${BOX_WORD[box]} — ${f.label} (about ${f.printCm[0]}×${f.printCm[1]} cm)` });
    }
    return out;
  };

  const leftWords = Object.entries(ai?.left || {})
    .filter(([, l]) => l.length)
    .map(([box, l]) => `${BOX_WORD[box]}: ${l.map((x) => `${x.label.toLowerCase()} (${x.why})`).join(", ")}.`);

  return (
    <div className="ap">
      <div className="ap-head">
        <div>
          <b className="ap-title">
            <span className="ap-spark" aria-hidden="true">
              ✦
            </span>{" "}
            Let the AI suggest where it prints
          </b>
          <p className="sm-note">
            It looks at your pictures and suggests 4–6 different tees, each pictured on {style ? styleLabel(style) : "the first ticked style"}
            {colour ? ` in ${colour.name}` : ""}. Tick the good ones — each ticked one is made as its own tee. One look costs about ₹0.2.
          </p>
        </div>
        <button type="button" className="sm-btn sm-btn-dark ap-ask" onClick={suggest} disabled={!style || !has || busy || disabled}>
          {busy ? "Working…" : ticked.length ? "Suggest more" : ai?.layouts?.length ? "Suggest again" : "AI: suggest places"}
        </button>
      </div>
      {!has && <p className="sm-note ap-wait">Add a picture in step 2 first.</p>}
      {has && !style && <p className="sm-note ap-wait">Tick a style in step 4 first.</p>}
      {ai?.busy && (
        <p className="sm-note ap-status" role="status">
          {ai.busy}
        </p>
      )}
      {ai?.error && (
        <p className="sa-warn" role="alert">
          {ai.error}
        </p>
      )}
      {ai?.seen && <p className="ap-seen">AI: “{ai.seen}”</p>}

      {ai?.layouts?.length > 0 && (
        <>
          <div className="ap-grid">
            {ai.layouts.map((l) => {
              const sides = shownSides(l, l.shot);
              const nameNow = l.name ?? layoutName(name, l, ticked.length);
              return (
                <div key={l.id} className={`ap-card${l.on ? " is-on" : ""}`}>
                  <label className="ap-tick">
                    <input type="checkbox" checked={l.on} disabled={disabled} onChange={(e) => patch(ai.run, l.id, { on: e.target.checked })} />
                    <span>
                      <b>{l.title}</b>
                      {l.top && <small className="ap-top">AI’s top pick</small>}
                    </span>
                  </label>
                  <button type="button" className="ap-pics" onClick={() => sides.length && setBig({ title: l.title, pictures: sides.map(([k, label]) => [l.shot[k], label]) })} disabled={!sides.length} aria-label={`See ${l.title} bigger`}>
                    {sides.length ? (
                      sides.slice(0, 2).map(([k, label]) => <img key={k} src={imageUrl(l.shot[k])} alt={`${l.title}, ${label.toLowerCase()}`} />)
                    ) : (
                      <span className="ap-pics-wait">{l.shooting ? "Drawing it on the tee…" : l.problem || (l.stale ? "Places changed" : "Waiting…")}</span>
                    )}
                  </button>
                  {l.reason && <p className="ap-why">{l.reason}</p>}
                  <p className="ap-where">{layoutWords(l)}</p>
                  {l.notes?.length > 0 && <p className="sa-warn">{l.notes.join(" ")}</p>}
                  {l.on && (
                    <label className="sm-field ap-name">
                      Name in the shop
                      <input value={nameNow} maxLength={58} disabled={disabled} onChange={(e) => patch(ai.run, l.id, { name: e.target.value })} />
                    </label>
                  )}
                  <div className="ap-acts">
                    <button type="button" className="sm-btn" onClick={() => setEditing(editing === l.id ? null : l.id)} disabled={disabled || busy} aria-expanded={editing === l.id}>
                      {editing === l.id ? "Done" : "Change places"}
                    </button>
                    {!busy && (l.stale || (!l.shot && !l.shooting)) && (
                      <button type="button" className="sm-btn" onClick={() => shootOne(ai.run, l, ai.ctx)} disabled={disabled || busy || !l.places.length}>
                        See it on the tee
                      </button>
                    )}
                  </div>
                  {editing === l.id && (
                    <div className="ap-edit">
                      {["front", "back", "sleeve"].map((side) => {
                        const now = l.places.find((p) => placeSide(p.spot) === side);
                        const opts = optionsFor(side);
                        return (
                          <label key={side} className="sm-field">
                            {SIDE_WORD[side]}
                            <select value={now ? `${now.picture}|${now.spot}` : ""} onChange={(e) => change(l, side, e.target.value)} disabled={disabled}>
                              <option value="">Nothing</option>
                              {opts.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        );
                      })}
                      {!l.places.length && <p className="sa-warn">Choose at least one place.</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="sm-note ap-foot">
            {ticked.length
              ? `${ticked.length} ticked — Make (on the right) makes ${ticked.length === 1 ? "it" : "each"} as ${ticked.length === 1 ? "a tee" : "its own tee"} in every ticked style and colour.`
              : "Tick the ones you like."}
            {ai.cost > 0 ? ` AI so far: ₹${ai.cost}.` : ""}
          </p>
          {leftWords.length > 0 && (
            <details className="ap-left">
              <summary>Places left out</summary>
              {leftWords.map((w) => (
                <p key={w} className="sm-note">
                  {w}
                </p>
              ))}
            </details>
          )}
        </>
      )}

      {big && (
        <div className="ap-big" role="dialog" aria-modal="true" aria-label={big.title} onClick={() => setBig(null)}>
          <div className="ap-big-box" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && setBig(null)}>
            <div className="ap-big-top">
              <b>{big.title}</b>
              <button type="button" className="sm-btn" onClick={() => setBig(null)} autoFocus>
                Close
              </button>
            </div>
            <div className="ap-big-pics">
              {big.pictures.map(([url, label]) => (
                <figure key={label}>
                  <img src={imageUrl(url)} alt={label} />
                  <figcaption>{label}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
