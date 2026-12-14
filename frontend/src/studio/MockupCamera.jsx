// studio/MockupCamera.jsx
//
// Takes the four mockup pictures (front, back, left, right) of a finished design without the design room around it
// — for the admin's Collection maker (25 Oct 2026). The 3D tee is drawn off screen in a 4:5 frame (so the pictures
// never get black side bars), each print area painted with the same renderer as the design room, then the
// same studio snapshots as the design room's Review are taken.
// Since 24 Nov 2026 the pictures are made on the garment's hanger photo when it has one (hangerPhoto.js); the 3D tee
// is only for a garment or colour without a photo.
//
// <MockupCamera job={{ id, garment, positions, size, colourHex, elements }} onDone={(pictures | null) => …} />
import { useEffect, useMemo, useRef, useState } from "react";
import Room3D from "./Room3D";
import { AreaRenderer, imageSrcs, loadImage } from "./konvaRender";
import { modelForGarment, placeArea, widenFor } from "./teeModel";
import { cropMockup } from "./mockupCrop";
import { areaPx } from "./designFinish";
import { fontsReady } from "./fonts";
import { hangerPictures } from "./hangerPhoto";

const SIDES = ["front", "back", "left", "right"];
const FRAME = { w: 640, h: 800 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default function MockupCamera({ job, onDone }) {
  const roomApi = useRef(null);
  const [areas, setAreas] = useState(null); // the painted areas, once fonts and pictures are in
  const [use3D, setUse3D] = useState(false); // no hanger photo for this garment / colour: the 3D tee's pictures
  const lit = useRef(false);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  const model = useMemo(() => modelForGarment(job.garment), [job.garment]);
  const lengthCm = ((job.garment?.sizeChart || []).find((r) => r.size === job.size)?.length || 30) * 2.54;
  const widen = widenFor(model, (job.garment?.sizeChart || []).find((r) => r.size === job.size));

  // 1. fonts and pictures loaded, every used area painted (without the editing outline)
  useEffect(() => {
    let alive = true;
    const renderers = [];
    (async () => {
      await fontsReady(job.elements);
      // (14 Dec 2026) a picture that didn't load used to be drawn anyway, as the editor's dashed gold box, and that box
      // went into the shop tee's photos. Now a failed picture is asked once more (konvaRender forgets failures), and if
      // it still doesn't come there are no pictures: null, "couldn't be taken", as for a tee that didn't draw.
      const loadAll = () => Promise.allSettled(imageSrcs(job.elements).map((src) => loadImage(src)));
      let got = await loadAll();
      if (got.some((r) => r.status === "rejected") && alive) got = await loadAll();
      if (!alive || !model) return;
      if (got.some((r) => r.status === "rejected")) return doneRef.current(null);
      const out = [];
      for (const pos of job.positions) {
        if (pos.side === "shorts") continue;
        const els = job.elements.filter((e) => e.position === pos.key);
        const spot = placeArea(model, pos, job.size, lengthCm);
        if (!els.length) {
          out.push({ key: pos.key, spot, spotKey: job.size, canvas: null, version: 0 });
          continue;
        }
        const { W, H } = areaPx(pos, job.size);
        const r = new AreaRenderer(W, H);
        renderers.push(r);
        out.push({ key: pos.key, spot, spotKey: job.size, canvas: r.render(els, { outline: false }), version: 1 });
      }
      setAreas(out);
    })();
    return () => {
      alive = false;
      renderers.forEach((r) => r.destroy());
    };
  }, [job, model, lengthCm]);

  // 2. the pictures on the garment's hanger photo (24 Nov 2026, the owner: "make the front image like this for all the
  // tees" — the SCENE tees on a wooden hanger); without a photo for this garment and colour, the 3D tee's
  useEffect(() => {
    if (!areas) return undefined;
    let alive = true;
    hangerPictures(job, model, areas)
      .catch(() => null)
      .then((pictures) => {
        if (!alive) return;
        if (pictures?.front && pictures?.back) doneRef.current(pictures);
        else setUse3D(true);
      });
    return () => {
      alive = false;
    };
  }, [areas, job, model]);

  // 3. (no hanger photo) once the 3D tee is drawn, the four pictures. (24 Nov 2026: it used to take them after 8 s even when the tee
  // wasn't there yet — on a slow line the round-neck model hadn't arrived and a live GTA tee got four pictures of the
  // empty stand. Now it waits up to 60 s for the tee, and without it there are no pictures: null, "couldn't be taken".)
  useEffect(() => {
    if (!areas || !use3D) return undefined;
    let alive = true;
    (async () => {
      for (let t = 0; t < 300 && alive && !(lit.current && roomApi.current); t++) await wait(200);
      await wait(600); // the decals settle
      const api = roomApi.current;
      if (!alive) return;
      if (!api || !lit.current) return doneRef.current(null);
      const pictures = {};
      for (const side of SIDES) pictures[side] = await cropMockup(api.snapshot(side));
      if (alive) doneRef.current(pictures.front && pictures.back ? pictures : null);
    })();
    return () => {
      alive = false;
    };
  }, [areas, use3D]);

  // (no 3D model for this garment: nothing to take)
  useEffect(() => {
    if (!model) doneRef.current(null);
  }, [model]);

  if (!model) return null;
  return (
    <div aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0, width: FRAME.w, height: FRAME.h, pointerEvents: "none" }}>
      {areas && use3D && (
        <Room3D
          ref={roomApi}
          model={model}
          widen={widen}
          colour={job.colourHex}
          areas={areas}
          interactive={false}
          onDrawn={() => {
            lit.current = true; // the tee is drawn (onLit only comes in the shop's boutique room, not this studio room)
          }}
        />
      )}
    </div>
  );
}
