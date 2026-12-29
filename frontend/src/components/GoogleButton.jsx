import { useEffect, useRef, useState } from "react";
import { loadGoogle } from "../utils/loginOptions";

// "Continue with Google" (29 Dec 2026). Google draws the button itself (its rule) and gives the page a signed ticket,
// which the backend checks. If its script is blocked, the button and its space are simply not there.
export default function GoogleButton({ clientId, onTicket, busy }) {
  const box = useRef(null);
  const latest = useRef(onTicket);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    latest.current = onTicket;
  }, [onTicket]);
  useEffect(() => {
    let left = false;
    loadGoogle()
      .then((id) => {
        if (left || !box.current) return;
        id.initialize({ client_id: clientId, callback: (r) => r?.credential && latest.current(r.credential), ux_mode: "popup", auto_select: false });
        box.current.replaceChildren();
        const width = Math.max(200, Math.min(400, Math.floor(box.current.clientWidth)));
        id.renderButton(box.current, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "rectangular", logo_alignment: "center", width });
      })
      .catch(() => !left && setGone(true));
    return () => {
      left = true;
    };
  }, [clientId]);
  if (gone) return null;
  return <div ref={box} style={{ minHeight: 44, display: "flex", justifyContent: "center", colorScheme: "light", opacity: busy ? 0.5 : 1, pointerEvents: busy ? "none" : "auto" }} />;
}
