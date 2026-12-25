// howitworks/HowItWorks.jsx — the "How it works" window: a silent half-minute video of a tee being designed (the real
// Design Room, recorded). It plays by itself; ✕, "Start designing", Back, Esc or a tap beside it closes it.
// Two recordings: the phone's screens and the laptop's. rules for opening by itself: videoRules.js.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBackClose } from "../utils/backClose";
import { STEPS, markSeen, playsByItself } from "./videoRules";
import phoneVideo from "../assets/videos/how-it-works-phone.mp4";
import laptopVideo from "../assets/videos/how-it-works-laptop.mp4";
import phonePoster from "../assets/videos/how-it-works-phone.jpg";
import laptopPoster from "../assets/videos/how-it-works-laptop.jpg";
import shopPhoneVideo from "../assets/videos/customize-shop-tee-phone.mp4";
import shopLaptopVideo from "../assets/videos/customize-shop-tee-laptop.mp4";
import shopPhonePoster from "../assets/videos/customize-shop-tee-phone.jpg";
import shopLaptopPoster from "../assets/videos/customize-shop-tee-laptop.jpg";
import teamPhoneVideo from "../assets/videos/team-order-phone.mp4";
import teamLaptopVideo from "../assets/videos/team-order-laptop.mp4";
import teamPhonePoster from "../assets/videos/team-order-phone.jpg";
import teamLaptopPoster from "../assets/videos/team-order-laptop.jpg";
import "./videoWindow.css";

// (only the addresses: a film is fetched when its window opens)
const FILMS = {
  start: { title: "How it works", phone: [phoneVideo, phonePoster], laptop: [laptopVideo, laptopPoster] },
  shop: { title: "Make this tee yours", phone: [shopPhoneVideo, shopPhonePoster], laptop: [shopLaptopVideo, shopLaptopPoster] },
  team: { title: "How team orders work", phone: [teamPhoneVideo, teamPhonePoster], laptop: [teamLaptopVideo, teamLaptopPoster] },
};

const PlayIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2Z" />
  </svg>
);

/** The button that opens it. small: only the ▶ (phones, where there is no room for the words). */
export function HowItWorksButton({ onClick, small = false, className = "" }) {
  return (
    <button type="button" className={`hiw-open${small ? " small" : ""} ${className}`} onClick={onClick} aria-label="How it works: watch the video" title="How it works">
      <PlayIcon />
      {!small && <span>How it works</span>}
    </button>
  );
}

// film: start | shop | team (videoRules.js)
// onGo: what the gold button does when it is more than closing (the home page: on to the garments)
export default function HowItWorks({ film = "start", onClose, onGo, cta = "Start designing" }) {
  // (read once: turning the phone while it plays must not start the other video)
  const [phone] = useState(() => window.innerWidth < 760 && window.innerHeight > window.innerWidth);
  const { title, [phone ? "phone" : "laptop"]: [src, poster] } = FILMS[film];
  const [paused, setPaused] = useState(() => !playsByItself(window));
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const video = useRef(null);
  const box = useRef(null);
  // Back closes the film first. Its step in the history is taken a moment after it opens: the design room takes its own
  // ("back to colour & size") as a shop tee arrives, and the film's must come after that one.
  const [onScreen, setOnScreen] = useState(false);
  useBackClose(onScreen, onClose);
  useEffect(() => {
    const t = setTimeout(() => setOnScreen(true), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    markSeen(film);
    const cameFrom = document.activeElement;
    box.current?.focus({ preventScroll: true });
    if (playsByItself(window)) play();
    return () => cameFrom?.focus?.({ preventScroll: true });
  }, [film]);

  function play() {
    const v = video.current;
    if (!v) return;
    v.muted = true; // (phones only let a silent video start by itself)
    // a phone saving its battery may still refuse: then ▶ is shown and a tap starts it
    v.play()?.then(() => setPaused(false)).catch(() => setPaused(true));
  }
  const toggle = () => (video.current?.paused ? play() : video.current?.pause());

  const onKey = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    } else if (e.key === "Tab") {
      // Tab stays inside the window
      const all = [...box.current.querySelectorAll("button")];
      const first = all[0];
      const last = all[all.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return createPortal(
    <div className="hiw-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`hiw ${phone ? "phone" : "laptop"}`} role="dialog" aria-modal="true" aria-labelledby="hiw-h" tabIndex={-1} ref={box} onKeyDown={onKey}>
        <div className="hiw-top">
          <h2 id="hiw-h">{title}</h2>
          <button type="button" className="hiw-x" onClick={onClose} aria-label="Close the video" title="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        {!failed && (
          <div className="hiw-screen">
            <video
              ref={video}
              src={src}
              poster={poster}
              muted
              playsInline
              preload={paused ? "none" : "auto"}
              disablePictureInPicture
              aria-hidden="true"
              onPlay={() => (setPaused(false), setEnded(false))}
              onPause={() => setPaused(true)}
              onEnded={() => setEnded(true)}
              onError={() => setFailed(true)}
            />
            <button type="button" className="hiw-play" data-on={paused && !ended ? "1" : undefined} onClick={toggle} aria-label={paused ? "Play the video" : "Pause the video"}>
              <PlayIcon />
            </button>
          </div>
        )}
        <ol className={failed ? "hiw-steps" : "hiw-hidden"}>
          {STEPS[film].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <div className="hiw-foot">
          {ended && !failed && (
            <button type="button" className="hiw-again" onClick={play}>Watch again</button>
          )}
          <button type="button" className="hiw-go" onClick={onGo || onClose}>{cta} →</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
