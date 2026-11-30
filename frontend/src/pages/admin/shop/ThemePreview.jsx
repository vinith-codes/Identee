// pages/admin/shop/ThemePreview.jsx — the Theme Studio's preview (1 Dec 2026): the REAL shop page in a frame, at
// laptop or phone width, showing the admin's draft. Every change is sent to the frame as it is made (the shop's
// utils/useShopTheme.js listens), so what is seen here is exactly what customers will see.
//   view: collection | home | tee | compare (the plain look and the theme, one over the other, with a slider)
import { useEffect, useRef, useState } from "react";
import { shopHref } from "../../../utils/siteUrls";

const FRAME_H = 760;
const WIDTH = { laptop: 1280, phone: 390 };
// the shop's address: another website on the live admin, this one on the laptop (shopHref decides the same way)
const shopOrigin = () => {
  try {
    return new URL(shopHref("/"), window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
};

// one frame, scaled down to fit the column (a laptop page is 1280 px wide)
function Frame({ src, name, screen, onFrame, style, title }) {
  const box = useRef(null);
  const [boxW, setBoxW] = useState(0);
  const w = WIDTH[screen];
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = boxW ? Math.min(1, boxW / w) : 1;
  return (
    <div ref={box} className="ts-frame-box" style={{ height: FRAME_H, ...style }}>
      <iframe
        ref={onFrame}
        key={`${name}|${src}`}
        name={name}
        src={src}
        title={title}
        className={`ts-frame${screen === "phone" ? " phone" : ""}`}
        style={{ width: w, height: FRAME_H / scale, transform: `scale(${scale})`, left: Math.max(0, ((boxW || w) - w * scale) / 2) }}
      />
    </div>
  );
}

export default function ThemePreview({ collection, theme, token, view, screen, teeSlug }) {
  const frames = useRef({});
  const [cut, setCut] = useState(50);
  const path = view === "home" ? "/ready-made" : view === "tee" && teeSlug ? `/ready-made/design/${teeSlug}` : `/ready-made/${collection}`;
  const src = shopHref(path);
  const themedName = `identee-preview:${token}`;
  const plainName = "identee-preview:plain";

  // send the draft to the themed frame(s): now, on every change, and whenever a frame says it is ready
  const latest = useRef(theme);
  const send = (win) => win?.postMessage({ type: "identee-theme-preview", key: collection, theme: latest.current }, shopOrigin());
  useEffect(() => {
    latest.current = theme;
    send(frames.current.themed?.contentWindow);
  }); // (every render: the theme object changes with each edit)

  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== shopOrigin()) return;
      const themed = frames.current.themed?.contentWindow;
      const plain = frames.current.plain?.contentWindow;
      if (e.data?.type === "identee-preview-ready" && e.source === themed) send(themed);
      // before / after: the two pages scroll together
      if (e.data?.type === "identee-preview-scrolled") {
        const other = e.source === themed ? plain : e.source === plain ? themed : null;
        other?.postMessage({ type: "identee-preview-scrollto", y: e.data.y }, shopOrigin());
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [collection]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!token) return <p className="sm-note">Getting the preview ready…</p>;

  if (view === "compare") {
    return (
      <div className="ts-compare">
        <div className="ts-compare-stack" style={{ height: FRAME_H }}>
          <Frame src={src} name={themedName} screen={screen} title="With the theme" onFrame={(el) => (frames.current.themed = el)} />
          <Frame
            src={src}
            name={plainName}
            screen={screen}
            title="The plain look"
            onFrame={(el) => (frames.current.plain = el)}
            style={{ position: "absolute", inset: 0, clipPath: `inset(0 ${100 - cut}% 0 0)` }}
          />
          <span className="ts-compare-line" style={{ left: `${cut}%` }} aria-hidden="true" />
          <span className="ts-tag l">Plain look</span>
          <span className="ts-tag r">With the theme</span>
        </div>
        <label className="ts-compare-slider">
          <span>Plain</span>
          <input type="range" min="0" max="100" value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label="Slide between the plain look and the theme" />
          <span>Theme</span>
        </label>
      </div>
    );
  }
  return <Frame src={src} name={themedName} screen={screen} title="What customers see" onFrame={(el) => (frames.current.themed = el)} />;
}
