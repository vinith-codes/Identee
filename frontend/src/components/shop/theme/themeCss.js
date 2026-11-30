// components/shop/theme/themeCss.js — the look of a themed collection (1 Dec 2026). Every colour and size comes from
// the theme's CSS variables (utils/themeLook.js themeVars), so one set of rules draws every collection's theme.
export const THEME_CSS = `
  .th-page { background: var(--t-bg); color: var(--t-text); position: relative; isolation: isolate; }
  .th-page .th-font { font-family: var(--t-font); }
  /* the shop's own parts (filters, tee cards, back link) in the theme's colours */
  .th-page .sh-wrap { --ink: var(--t-text); --muted: var(--t-muted); --gold: var(--t-accent); --cream: var(--t-surface);
    --line: color-mix(in srgb, var(--t-text) 18%, transparent); }
  .th-page .sh-chip, .th-page .sh-search, .th-page .sh-filters select, .th-page .sh-filterbtn, .th-page .sh-more-btn, .th-page .sh-back,
  .th-page .sh-backlink, .th-page .sh-pair-btn { background: var(--t-surface); color: var(--t-text); border-color: color-mix(in srgb, var(--t-text) 22%, transparent); }
  .th-page .sh-chip.on, .th-page .sh-more-btn:hover, .th-page .sh-pair-btn:hover { background: var(--t-accent); color: var(--t-bg); border-color: var(--t-accent); }
  .th-page .sh-backlink:hover { background: var(--t-surface); border-color: var(--t-accent); }
  .th-page .sh-pill { background: color-mix(in srgb, var(--t-accent) 22%, var(--t-surface)); color: var(--t-text); }
  .th-page .sh-clear, .th-page .sh-perks a { color: var(--t-accent2); }
  .th-page .sh-perks { background: var(--t-surface); color: var(--t-text); }
  .th-page .sh-empty { background: var(--t-surface); }
  .th-page .sh-skel { background: linear-gradient(90deg, var(--t-surface), color-mix(in srgb, var(--t-surface) 70%, var(--t-text)), var(--t-surface)); background-size: 200% 100%; }
  .th-page .sh-card-img { border-radius: var(--t-r); }
  .th-page .sh-dot.on { box-shadow: 0 0 0 2px var(--t-bg), 0 0 0 3.5px var(--t-text); }
  .th-page .sh-tag { background: color-mix(in srgb, var(--t-bg) 88%, transparent); color: var(--t-text); }
  .th-page .sh-badge.gold { background: var(--t-accent); color: var(--t-bg); }
  .th-page .sh-member { color: var(--t-accent2); }
  .th-page .sh-ready-head h2, .th-page .sh-stylebar h2 { font-family: var(--t-font); }
  .th-page.th-nofilters .sh-bar, .th-page.th-nofilters .sh-swatches, .th-page.th-nofilters .sh-meta, .th-page.th-nofilters .sh-cats { display: none; }
  .th-page.th-noback .sh-card-alt { display: none; }
  .th-c-framed-gold .sh-card-img { box-shadow: 0 0 0 1px color-mix(in srgb, var(--t-accent) 65%, transparent), 0 0 0 5px color-mix(in srgb, var(--t-accent) 12%, transparent); }
  .th-c-neon-outline .sh-card-img { box-shadow: 0 0 0 1px var(--t-accent), 0 0 16px color-mix(in srgb, var(--t-accent) 45%, transparent); }
  .th-c-glow .sh-card-img { box-shadow: 0 12px 30px color-mix(in srgb, var(--t-accent) 28%, transparent); }
  .th-c-plain .sh-card-img { box-shadow: 0 0 0 1px color-mix(in srgb, var(--t-text) 14%, transparent); }

  .th-offer { display: flex; gap: 6px 14px; justify-content: center; align-items: center; flex-wrap: wrap; padding: 9px 16px; background: var(--t-accent);
    color: var(--t-bg); font-weight: 700; font-size: 13.5px; text-align: center; border-radius: 12px; margin: 0 0 14px; }
  .th-offer code { font: 800 13px/1 inherit; font-family: inherit; border: 1.5px dashed currentColor; padding: 4px 8px; border-radius: 6px; letter-spacing: .04em; }

  .th-hero { position: relative; display: grid; align-items: end; overflow: hidden; border-radius: calc(var(--t-r) + 6px); background: var(--t-surface); margin: 0 0 18px; }
  .th-hero.h-short { min-height: 240px; } .th-hero.h-medium { min-height: 340px; } .th-hero.h-tall { min-height: 460px; }
  .th-hero-bg { position: absolute; inset: 0; background-size: cover; z-index: 0; }
  .th-hero-bg.zoom { animation: th-kb 18s ease-in-out infinite alternate; }
  @keyframes th-kb { to { transform: scale(1.1); } }
  .th-hero::before { content: ""; position: absolute; inset: 0; z-index: 1; opacity: var(--t-dark);
    background: linear-gradient(90deg, var(--t-bg) 0%, color-mix(in srgb, var(--t-bg) 80%, transparent) 32%, transparent 74%), linear-gradient(0deg, var(--t-bg) 0%, transparent 42%); }
  .th-hero.centre { align-items: center; }
  .th-hero.centre::before { background: radial-gradient(ellipse at center, color-mix(in srgb, var(--t-bg) 78%, transparent) 0%, transparent 75%), linear-gradient(0deg, var(--t-bg) 0%, transparent 45%); }
  .th-hero-in { position: relative; z-index: 2; display: grid; gap: 10px; max-width: 600px; padding: 40px 34px 34px; }
  .th-hero.centre .th-hero-in { margin: 0 auto; text-align: center; justify-items: center; }
  .th-kicker { font-size: 12px; letter-spacing: .22em; text-transform: uppercase; color: var(--t-accent2); font-weight: 700; }
  .th-headline { margin: 0; font-family: var(--t-font); font-weight: 700; font-size: calc(clamp(30px, 5vw, 54px) * var(--t-hs)); line-height: 1.06; text-wrap: balance; overflow-wrap: anywhere; }
  .th-tagline { margin: 0; color: var(--t-muted); font-size: 16px; max-width: 46ch; }
  .th-btn { justify-self: start; display: inline-flex; align-items: center; min-height: 44px; padding: 0 22px; border: 0; border-radius: 999px; background: var(--t-accent);
    color: var(--t-bg); font: 700 14.5px/1 inherit; font-family: inherit; text-decoration: none; cursor: pointer; }
  .th-btn:hover { filter: brightness(1.08); }
  .th-btn:focus-visible { outline: 3px solid var(--t-accent2); outline-offset: 2px; }
  .th-hero.centre .th-btn { justify-self: center; }
  .th-pattern { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; opacity: .55; z-index: 1; }

  .th-badges { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 0 0 18px; }
  .th-badges span { font-size: 13px; font-weight: 600; padding: 7px 14px; border-radius: 999px; background: var(--t-surface); border: 1px solid color-mix(in srgb, var(--t-accent) 55%, transparent); }
  .th-filters-title { margin: 6px 0 10px; font-size: 13px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: var(--t-accent2); }

  .th-box { margin: 22px 0; padding: 24px; border-radius: calc(var(--t-r) + 4px); background: var(--t-surface); display: grid; gap: 10px; }
  .th-box h3 { margin: 0; font-family: var(--t-font); font-size: 24px; line-height: 1.15; }
  .th-box p { margin: 0; color: var(--t-muted); font-size: 15px; white-space: pre-line; }
  .th-make { grid-template-columns: minmax(0, 1fr) auto; align-items: center; background: linear-gradient(120deg, color-mix(in srgb, var(--t-accent) 28%, var(--t-surface)), var(--t-surface)); }
  .th-spot { grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 22px; align-items: center; border: 1px solid color-mix(in srgb, var(--t-accent) 40%, transparent); }
  .th-spot-pic { position: relative; display: block; aspect-ratio: 4 / 5; border-radius: var(--t-r); overflow: hidden; background: #f3f1ec; }
  .th-spot-pic img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .th-reviews { grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
  .th-reviews h3 { grid-column: 1 / -1; }
  .th-review { background: color-mix(in srgb, var(--t-bg) 55%, transparent); border-radius: 12px; padding: 14px; font-size: 14px; display: grid; gap: 6px; }
  .th-review b { color: var(--t-accent2); letter-spacing: .1em; }
  .th-review small { color: var(--t-muted); }
  .th-faq details { border-top: 1px solid color-mix(in srgb, var(--t-text) 14%, transparent); padding: 10px 0; }
  .th-faq summary { cursor: pointer; font-weight: 700; font-size: 15px; }
  .th-faq details p { margin-top: 8px; }
  .th-foot { text-align: center; padding: 30px 16px 6px; font-family: var(--t-font); font-size: 19px; color: var(--t-accent2);
    border-top: 1px solid color-mix(in srgb, var(--t-text) 12%, transparent); margin-top: 28px; }

  .th-fx { position: absolute; inset: 0; pointer-events: none; z-index: 3; overflow: hidden; }
  .th-fx i { position: absolute; bottom: -20px; border-radius: 50%; animation: th-rise linear infinite; }
  .th-fx.sparkles i { width: 4px; height: 4px; background: var(--t-accent2); box-shadow: 0 0 8px var(--t-accent2); }
  .th-fx.lamps i { width: 7px; height: 10px; border-radius: 50% 50% 45% 45%; background: radial-gradient(circle at 50% 70%, #fff6c8, var(--t-accent) 60%, transparent 70%); }
  @keyframes th-rise { from { transform: translateY(0); opacity: 0; } 15% { opacity: .9; } to { transform: translateY(-520px); opacity: 0; } }
  .th-neon .th-headline { text-shadow: 0 0 6px var(--t-accent), 0 0 18px var(--t-accent); animation: th-flick 4s infinite; }
  @keyframes th-flick { 0%, 92%, 100% { opacity: 1; } 94% { opacity: .6; } 96% { opacity: 1; } 97% { opacity: .7; } }
  @media (prefers-reduced-motion: reduce) { .th-fx { display: none; } .th-neon .th-headline, .th-hero-bg.zoom { animation: none; } }

  /* the Shop home's card for a themed collection */
  .th-card { position: relative; display: grid; align-content: end; width: 100%; min-width: 0; height: 100%; min-height: 380px; border-radius: 20px; overflow: hidden; text-decoration: none;
    background: var(--t-surface); color: var(--t-text); transition: transform .3s ease, box-shadow .3s ease; box-shadow: 0 0 0 2px var(--t-accent); }
  .th-card:hover { transform: translateY(-4px); box-shadow: 0 0 0 2px var(--t-accent), 0 20px 40px -20px rgba(21,19,15,.45); }
  .th-card:focus-visible { outline: 3px solid var(--t-accent2); outline-offset: 3px; }
  .th-card-bg { position: absolute; inset: 0; background-size: cover; }
  .th-card::before { content: ""; position: absolute; inset: 0; z-index: 1; background: linear-gradient(180deg, transparent 20%, color-mix(in srgb, var(--t-bg) 70%, transparent) 55%, var(--t-bg) 92%); }
  .th-card-in { position: relative; z-index: 2; display: grid; gap: 6px; padding: 20px; }
  .th-card-in b { font-family: var(--t-font); font-size: 26px; line-height: 1.1; font-weight: 700; }
  .th-card-in > span:not(.th-btn) { font-size: 13.5px; color: var(--t-muted); }
  .th-card .th-btn { margin-top: 8px; min-height: 38px; font-size: 13.5px; }

  /* a tee's page: a strip in its collection's theme */
  .th-strip { position: relative; display: flex; gap: 10px 18px; align-items: center; justify-content: space-between; flex-wrap: wrap; padding: 14px 20px;
    border-radius: 16px; overflow: hidden; margin: 0 0 16px; background: var(--t-surface); color: var(--t-text); text-decoration: none; }
  .th-strip-bg { position: absolute; inset: 0; background-size: cover; background-position: right center; }
  .th-strip::before { content: ""; position: absolute; inset: 0; z-index: 1; background: linear-gradient(90deg, var(--t-bg) 35%, color-mix(in srgb, var(--t-bg) 35%, transparent)); }
  .th-strip > :not(.th-strip-bg) { position: relative; z-index: 2; }
  .th-strip b { font-family: var(--t-font); font-size: 20px; line-height: 1.15; display: block; }
  .th-strip .th-btn { min-height: 36px; font-size: 13px; }

  @media (max-width: 760px) {
    .th-hero.h-short { min-height: 220px; } .th-hero.h-medium { min-height: 300px; } .th-hero.h-tall { min-height: 380px; }
    .th-hero-in { padding: 26px 18px 22px; }
    .th-hero-bg { background-position-x: var(--t-focus, right) !important; }
    .th-tagline { font-size: 14.5px; }
    .th-spot, .th-make { grid-template-columns: minmax(0, 1fr); }
    .th-box { padding: 18px; }
    .th-box h3 { font-size: 21px; }
  }
`;
