// IDENTEE Wall — "Send the print files" (7 Dec 2026). The owner: "Ask only the t-shirt mockup. When any user ordered
// the t-shirt we'll get the 4k picture". A tee is posted with its pictures only; when it is ordered, the maker is
// emailed and sends the 4K print file of each print here (My Wall, or the email's link: /wall/me?files=<tee>). Each file
// is sent as it is picked (only the team sees it), then all are handed in with one button. Sent once, kept for every
// later order.
import { useState } from "react";
import { imageUrl } from "../utils/imageUrl";
import wallService, { wallError } from "../services/wallService";
import { FOUR_K, sameShape } from "./wallHelpers";
import { Sheet } from "./WallBits";
import { FileBox } from "./PostSheet";

const SIDE_WORDS = { front: "Front", back: "Back", left: "Left sleeve", right: "Right sleeve" };

/**
 * @param post the maker's own tee (from /api/wall/mine: post.files = { asked, waiting: [{ index, side, place, kind,
 *             picture?, width?, height? }] })
 * @param onSent(post) the tee as it is after the files went in
 */
export default function FilesSheet({ post, onClose, onSent }) {
  const [picked, setPicked] = useState({}); // index -> { url, width, height, preview }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const waiting = post?.files?.waiting || [];
  const ready = waiting.filter((w) => picked[w.index]?.url);

  const send = async () => {
    if (!ready.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await wallService.sendTeeFiles(post.id, Object.fromEntries(ready.map((w) => [w.index, picked[w.index].url])));
      onSent?.(r.post);
      if (!r.left) setDone(true);
      else setPicked({});
    } catch (err) {
      setError(wallError(err, "The files could not be handed in. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <Sheet title="Thank you!" onClose={onClose}>
        <p className="wl-about">
          We have the 4K print file{(post.files?.sent || 0) > 1 ? "s" : ""} for <b>“{post.title}”</b>. {post.files?.ordered === false ? "We keep the files for every order of this tee" : "We print the order now, and keep the files for every later order"} — you won’t be asked again.
        </p>
        <div className="wl-row">
          <button type="button" className="wl-btn dark" onClick={onClose}>
            Done
          </button>
        </div>
      </Sheet>
    );

  return (
    <Sheet title="Send the print files" onClose={onClose} wide>
      <div className="wl-owe" style={{ marginBottom: 12 }}>
        {post.image && <img src={imageUrl(post.image, 200)} alt="" />}
        <span>
          <b>“{post.title}”</b>{post.files?.ordered === false ? ":" : " was ordered."} We print it from your 4K print file{waiting.length === 1 ? "" : "s"}: the same design, at least {FOUR_K} px on the longer side. A PNG with a see-through background is best. Only our team sees {waiting.length === 1 ? "it" : "them"}.
        </span>
      </div>
      {waiting.map((w) => (
        <fieldset className="wl-side" key={w.index}>
          <legend>
            {SIDE_WORDS[w.side] || "Print"}
            {/* (a sleeve's one place has the sleeve's own name: said once) */}
            {w.place && w.place.toLowerCase() !== (SIDE_WORDS[w.side] || "").toLowerCase() ? <small> · {w.place}</small> : null}
          </legend>
          {w.kind === "bigger" && w.picture && (
            <div className="wl-print-row" style={{ borderTop: 0, paddingTop: 0 }}>
              <img src={imageUrl(w.picture, 160)} alt="" />
              <div>
                <b>This picture, bigger</b>
                <small>
                  {w.width ? `On the tee it is ${w.width} × ${w.height} px. ` : ""}Send the same picture at {FOUR_K} px or more (the same shape).
                </small>
              </div>
            </div>
          )}
          <FileBox
            kind="print"
            label="4K print file"
            hint={`At least ${FOUR_K} px · only our team sees it`}
            value={picked[w.index] || null}
            check={(s) => (w.kind === "bigger" && w.width && w.height && !sameShape(s.width, s.height, w.width, w.height) ? `This file is a different shape (${s.width} × ${s.height}) from the picture on the tee (${w.width} × ${w.height}). Send the same picture, only bigger.` : "")}
            onChange={(v) => setPicked((cur) => ({ ...cur, [w.index]: v }))}
          />
        </fieldset>
      ))}
      {error && (
        <p className="wl-err" role="alert">
          {error}
        </p>
      )}
      <div className="wl-row">
        <button type="button" className="wl-btn gold" onClick={send} disabled={busy || !ready.length}>
          {busy ? "Sending…" : ready.length && ready.length < waiting.length ? `Hand in ${ready.length} of ${waiting.length}` : waiting.length === 1 ? "Hand in the print file" : "Hand in the print files"}
        </button>
        <button type="button" className="wl-btn" onClick={onClose} disabled={busy}>
          Later
        </button>
      </div>
      <p className="wl-fine" style={{ marginBottom: 0 }}>
        You send {waiting.length === 1 ? "it" : "them"} once: we keep {waiting.length === 1 ? "it" : "them"} for every later order of this tee.
      </p>
    </Sheet>
  );
}
