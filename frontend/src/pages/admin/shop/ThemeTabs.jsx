// pages/admin/shop/ThemeTabs.jsx — the Theme Studio's settings, one tab each (1 Dec 2026). Each tab only changes the
// draft (`set`); saving, publishing and the AI are the page's (ThemeStudioPage.jsx). Plain words for the owner.
import { useState } from "react";
import { CARDS, EFFECTS, FESTIVALS, FONTS, PALETTE_NAMES, PATTERNS, PRESETS, SECTIONS, SORTS, contrast, fontStack, loadFont, themeChecks } from "../../../utils/themeLook";
import { imageUrl } from "../../../utils/imageUrl";

const Group = ({ title, note, children }) => (
  <section className="ts-grp">
    <div className="ts-grp-t">
      <b>{title}</b>
      {note && <small>{note}</small>}
    </div>
    {children}
  </section>
);
const Choice = ({ options, value, onPick }) => (
  <div className="ts-choice">
    {Object.entries(options).map(([k, label]) => (
      <button key={k} type="button" aria-pressed={k === value} onClick={() => onPick(k)}>
        {label}
      </button>
    ))}
  </div>
);
const Field = ({ label, value, onChange, area = false, type = "text", max, hint }) => (
  <label className="ts-field">
    <span>
      {label}
      {max ? <em className={String(value || "").length > max ? "bad" : ""}>{`${String(value || "").length}/${max}`}</em> : null}
    </span>
    {area ? <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={3} /> : <input type={type} value={value} onChange={(e) => onChange(e.target.value)} />}
    {hint && <small>{hint}</small>}
  </label>
);
const AiBtn = ({ children, onClick, busy, cost, disabled }) => (
  <button type="button" className="sm-btn ts-ai" onClick={onClick} disabled={Boolean(busy) || disabled}>
    ✦ {children}
    {cost ? <small> · ~₹{cost}</small> : null}
  </button>
);
const lookOf = (t) => ({ palette: t.palette, font: t.font, pattern: t.pattern, card: t.card, effect: t.effect });
const sameLook = (t, p) => t.font === p.font && t.palette.bg === p.palette.bg && t.palette.accent === p.palette.accent && t.pattern === p.pattern;

function Swatches({ palette }) {
  return (
    <span className="ts-sw" aria-hidden="true">
      {Object.values(palette).map((c, i) => (
        <i key={i} style={{ background: c }} />
      ))}
    </span>
  );
}

export function ThemeTab(props) {
  const { tab, theme: t, set, data, ai, busy, act, goTab, schedule, setSchedule, choices, setChoices } = props;
  const [ask, setAsk] = useState("");
  const [tplName, setTplName] = useState("");
  const [copyTo, setCopyTo] = useState("");
  const setW = (k, v) => set({ ...t, words: { ...t.words, [k]: v } });
  const setB = (k, v) => set({ ...t, banner: { ...t.banner, [k]: v } });
  const textCost = data.ai.textInr ? Math.max(0.1, data.ai.textInr) : 0;
  const bannerCost = data.ai.bannerInr;

  if (tab === "start") {
    const looks = [...(data.aiLook ? [{ name: "The AI's theme for this collection", ...data.aiLook, ai: true }] : []), ...PRESETS];
    return (
      <>
        <Group title="Ready-made looks" note="free, no AI">
          <p className="ts-help">Changes the colours, font, pattern, cards and effect. Your words and banner stay.</p>
          <div className="ts-presets">
            {looks.map((p) => (
              <button key={p.name} type="button" className="ts-preset" aria-pressed={sameLook(t, p)} onMouseEnter={() => loadFont(p.font)} onClick={() => set({ ...t, ...lookOf(p) })}>
                <Swatches palette={p.palette} />
                <b style={{ fontFamily: fontStack(p.font) }}>{p.name}</b>
                <small>
                  {p.font} · {PATTERNS[p.pattern]}
                </small>
              </button>
            ))}
            {data.templates.map((p, i) => (
              <div key={`tpl-${p.name}`} className="ts-preset is-own">
                <button type="button" className="ts-preset-use" aria-pressed={sameLook(t, p)} onMouseEnter={() => loadFont(p.font)} onClick={() => set({ ...t, ...lookOf(p) })}>
                  <Swatches palette={p.palette} />
                  <b style={{ fontFamily: fontStack(p.font) }}>{p.name}</b>
                  <small>Your saved look</small>
                </button>
                <button type="button" className="ts-x" aria-label={`Delete the saved look ${p.name}`} onClick={() => act("deleteTemplate", i)}>
                  ×
                </button>
              </div>
            ))}
          </div>
        </Group>
        <Group title="Or let the AI make it" note="looks at this collection's tees">
          <div className="ts-row">
            <AiBtn busy={busy} cost={Math.round((textCost + bannerCost) * 10) / 10} onClick={() => ai({ mode: "all" })} disabled={!data.ai.text}>
              Make the whole theme with AI
            </AiBtn>
            <AiBtn busy={busy} cost={textCost} onClick={() => ai({ mode: "three" })} disabled={!data.ai.text}>
              3 choices to pick from
            </AiBtn>
          </div>
          <p className="ts-help">The whole theme includes a new banner picture. The 3 choices change colours, font and words; the banner stays.</p>
        </Group>
        <ChoicesBox choices={choices} setChoices={setChoices} set={set} />
        <Group title="Simple or all settings">
          <p className="ts-help">Simple shows only the main tabs. Pick “All settings” at the top for sections, offer, tees and where the theme shows.</p>
        </Group>
      </>
    );
  }

  if (tab === "ai") {
    return (
      <>
        {data.newTees > 0 && (
          <div className="ts-notice">
            <span>
              <b>
                {data.newTees} new tee{data.newTees === 1 ? " was" : "s were"}
              </b>{" "}
              added to {data.name} after the AI made this theme.
            </span>
            <div className="ts-row">
              <AiBtn busy={busy} cost={Math.round((textCost + bannerCost) * 10) / 10} onClick={() => ai({ mode: "all" })}>
                Refresh the theme with the new tees
              </AiBtn>
              <button type="button" className="sm-btn sm-btn-link" onClick={() => act("keepTheme")}>
                Keep it as it is
              </button>
            </div>
          </div>
        )}
        {!data.ai.text && <p className="sm-error">The AI is not set up on this server.</p>}
        <Group title="Make the whole theme" note={`looks at all ${data.tees.length} tees`}>
          <p className="ts-help">The AI picks colours, font, pattern, words and draws a new banner picture. You can undo it.</p>
          <div className="ts-row">
            <AiBtn busy={busy} cost={Math.round((textCost + bannerCost) * 10) / 10} onClick={() => ai({ mode: "all" })} disabled={!data.ai.text}>
              Make theme with AI
            </AiBtn>
            <AiBtn busy={busy} cost={textCost} onClick={() => ai({ mode: "all", banner: false })} disabled={!data.ai.text}>
              Same, keep my banner
            </AiBtn>
            <AiBtn busy={busy} cost={textCost} onClick={() => ai({ mode: "three" })} disabled={!data.ai.text}>
              3 choices
            </AiBtn>
          </div>
        </Group>
        <ChoicesBox choices={choices} setChoices={setChoices} set={set} />
        <Group title="Change only one part" note="keeps the rest">
          <div className="ts-row">
            <AiBtn busy={busy} cost={textCost} onClick={() => ai({ mode: "words" })} disabled={!data.ai.text}>
              New words
            </AiBtn>
            <AiBtn busy={busy} cost={Math.round((textCost + bannerCost) * 10) / 10} onClick={() => ai({ mode: "banner" })} disabled={!data.ai.text || !data.ai.picture}>
              New banner
            </AiBtn>
            <AiBtn busy={busy} cost={textCost} onClick={() => ai({ mode: "colours" })} disabled={!data.ai.text}>
              New colours
            </AiBtn>
          </div>
        </Group>
        <Group title="Rewrite the words">
          <div className="ts-row">
            {[
              ["short", "Shorter"],
              ["festive", "More festive"],
              ["ta", "Tamil"],
              ["ml", "Malayalam"],
              ["hi", "Hindi"],
            ].map(([m, l]) => (
              <AiBtn key={m} busy={busy} cost={textCost} onClick={() => ai({ mode: m })} disabled={!data.ai.text}>
                {l}
              </AiBtn>
            ))}
          </div>
        </Group>
        <Group title="Tell the AI what you want">
          <div className="ts-row">
            {["Devotional", "Festive", "Premium", "Street", "Bold and bright", "Calm and minimal"].map((m) => (
              <button key={m} type="button" className="ts-chip" onClick={() => setAsk((a) => (a ? `${a}, ${m.toLowerCase()}` : m))}>
                {m}
              </button>
            ))}
          </div>
          <label className="ts-field">
            <span>In your own words</span>
            <textarea rows={3} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="e.g. make it feel like Sabarimala at night, more saffron, fewer words" maxLength={400} />
          </label>
          <div className="ts-row">
            <AiBtn busy={busy} cost={textCost} onClick={() => ask.trim() && ai({ mode: "ask", ask })} disabled={!data.ai.text || !ask.trim()}>
              Make it
            </AiBtn>
          </div>
          <p className="ts-help">If your ask needs a new banner picture, the AI draws one too (~₹{bannerCost}).</p>
        </Group>
      </>
    );
  }

  if (tab === "colours") {
    const p = t.palette;
    const c1 = contrast(p.text, p.bg);
    const c2 = contrast(p.bg, p.accent);
    return (
      <>
        <Group title="Colours">
          <div className="ts-colours">
            {Object.keys(PALETTE_NAMES).map((k) => (
              <label key={k}>
                <input type="color" value={p[k]} onChange={(e) => set({ ...t, palette: { ...p, [k]: e.target.value } })} aria-label={PALETTE_NAMES[k]} />
                <span>
                  {PALETTE_NAMES[k]}
                  <b>{p[k]}</b>
                </span>
              </label>
            ))}
          </div>
          <div className="ts-check">
            <span className={c1 >= 4.5 ? "good" : "bad"}>
              Words on the background {c1.toFixed(1)} {c1 >= 4.5 ? "✓ easy to read" : "✗ hard to read"}
            </span>
            <span className={c2 >= 3 ? "good" : "bad"}>
              Button words {c2.toFixed(1)} {c2 >= 3 ? "✓" : "✗"}
            </span>
          </div>
          <div className="ts-row">
            <AiBtn busy={busy} cost={textCost} onClick={() => ai({ mode: "colours" })} disabled={!data.ai.text}>
              Take colours from the tees
            </AiBtn>
            {data.aiLook && (
              <button type="button" className="sm-btn" onClick={() => set({ ...t, palette: { ...data.aiLook.palette } })}>
                Back to the AI&apos;s colours
              </button>
            )}
          </div>
        </Group>
        <Group title="Heading font">
          <select className="ts-select" value={t.font} onChange={(e) => set({ ...t, font: e.target.value })}>
            {FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <div className="ts-fontsample" style={{ fontFamily: fontStack(t.font) }}>
            {t.words.headline}
          </div>
        </Group>
        <Group title="Heading size">
          <input type="range" min="0.8" max="1.3" step="0.05" value={t.hs} onChange={(e) => set({ ...t, hs: Number(e.target.value) })} aria-label="Heading size" />
        </Group>
      </>
    );
  }

  if (tab === "banner") {
    const b = t.banner;
    return (
      <>
        <Group title="Picture">
          <Choice options={{ ai: "AI picture", upload: "My upload", plain: "Plain colour" }} value={b.src} onPick={(v) => setB("src", v)} />
          {b.src !== "plain" && (b.src === "upload" ? b.uploadUrl : b.aiUrl) && (
            <img className="ts-banner-thumb" src={imageUrl(b.src === "upload" ? b.uploadUrl : b.aiUrl, 600)} alt="The banner picture" />
          )}
          <label className="ts-field">
            <span>Upload a banner (a wide picture, about 1920 × 1080)</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => e.target.files[0] && act("uploadBanner", e.target.files[0])} disabled={Boolean(busy)} />
          </label>
          <div className="ts-row">
            <AiBtn busy={busy} cost={Math.round((textCost + bannerCost) * 10) / 10} onClick={() => ai({ mode: "banner" })} disabled={!data.ai.text || !data.ai.picture}>
              New AI picture
            </AiBtn>
          </div>
        </Group>
        <Group title="Words on the banner">
          <Choice options={{ left: "Left", centre: "Centre" }} value={b.layout} onPick={(v) => setB("layout", v)} />
        </Group>
        <Group title="Height">
          <Choice options={{ short: "Short", medium: "Medium", tall: "Tall" }} value={b.height} onPick={(v) => setB("height", v)} />
        </Group>
        <Group title="Picture focus" note="the part that stays in view on phones">
          <Choice options={{ left: "Left", center: "Middle", right: "Right" }} value={b.focus} onPick={(v) => setB("focus", v)} />
        </Group>
        <Group title="Movement">
          <Choice options={{ none: "Still", zoom: "Gentle zoom" }} value={b.motion} onPick={(v) => setB("motion", v)} />
        </Group>
        <Group title="Darkness behind the words">
          <input type="range" min="0" max="1" step="0.05" value={b.dark} onChange={(e) => setB("dark", Number(e.target.value))} aria-label="Darkness behind the words" />
        </Group>
      </>
    );
  }

  if (tab === "words") {
    const w = t.words;
    const faq = t.faq;
    const setFaq = (list) => set({ ...t, faq: list });
    return (
      <>
        <Group title="Banner">
          <Field label="Above the heading" value={w.kicker} onChange={(v) => setW("kicker", v)} max={40} />
          <Field label="Heading" value={w.headline} onChange={(v) => setW("headline", v)} max={34} hint="Keep it under 35 letters so it fits a phone." />
          <Field label="Line under it" value={w.tagline} onChange={(v) => setW("tagline", v)} area max={120} />
          <Field label="Button" value={w.button} onChange={(v) => setW("button", v)} max={24} />
        </Group>
        <Group title="Other words">
          <Field label="Selling points (split with |)" value={w.badges.join(" | ")} onChange={(v) => setW("badges", v.split("|").map((x) => x.trimStart()))} hint="Up to 4." />
          <Field label="Filter bar title" value={w.filtersTitle} onChange={(v) => setW("filtersTitle", v)} max={30} />
          <Field label="Closing line" value={w.footerLine} onChange={(v) => setW("footerLine", v)} max={120} />
        </Group>
        <Group title="Make your own box">
          <Field label="Title" value={w.makeTitle} onChange={(v) => setW("makeTitle", v)} max={60} />
          <Field label="Text" value={w.makeText} onChange={(v) => setW("makeText", v)} area max={240} />
        </Group>
        <Group title="Story box">
          <Field label="Title" value={w.storyTitle} onChange={(v) => setW("storyTitle", v)} max={60} />
          <Field label="Text" value={w.storyText} onChange={(v) => setW("storyText", v)} area max={600} />
        </Group>
        <Group title="Questions" note="up to 6">
          {faq.map((f, i) => (
            <div key={i} className="ts-faq">
              <Field label={`Question ${i + 1}`} value={f.q} onChange={(v) => setFaq(faq.map((x, j) => (j === i ? { ...x, q: v } : x)))} max={120} />
              <Field label="Answer" value={f.a} onChange={(v) => setFaq(faq.map((x, j) => (j === i ? { ...x, a: v } : x)))} area max={500} />
              <button type="button" className="sm-btn sm-btn-link" onClick={() => setFaq(faq.filter((_, j) => j !== i))}>
                Remove this question
              </button>
            </div>
          ))}
          {faq.length < 6 && (
            <button type="button" className="sm-btn" onClick={() => setFaq([...faq, { q: "", a: "" }])}>
              + Add a question
            </button>
          )}
          <p className="ts-help">Turn the Questions section on in Sections (All settings) to show them.</p>
        </Group>
      </>
    );
  }

  if (tab === "sections") {
    const move = (i, d) => {
      const order = [...t.order];
      const j = i + d;
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      set({ ...t, order });
    };
    return (
      <Group title="Sections on the page" note="tick to show · arrows change the order">
        {t.order.map((k, i) => (
          <div key={k} className="ts-sec">
            <label className="ts-chk">
              <input type="checkbox" checked={k === "grid" || t.on[k]} disabled={k === "grid"} onChange={(e) => set({ ...t, on: { ...t.on, [k]: e.target.checked } })} />
              {SECTIONS[k]}
              {k === "grid" && <small> (always shown)</small>}
            </label>
            <span className="ts-mv">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${SECTIONS[k]} up`}>
                ↑
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === t.order.length - 1} aria-label={`Move ${SECTIONS[k]} down`}>
                ↓
              </button>
            </span>
          </div>
        ))}
      </Group>
    );
  }

  if (tab === "look") {
    return (
      <>
        <Group title="Tee cards">
          <Choice options={CARDS} value={t.card} onPick={(v) => set({ ...t, card: v })} />
        </Group>
        <Group title="Corner shape">
          <input type="range" min="0" max="24" step="1" value={t.radius} onChange={(e) => set({ ...t, radius: Number(e.target.value) })} aria-label="Corner roundness" />
        </Group>
        <Group title="Show the back on hover">
          <label className="ts-chk">
            <input type="checkbox" checked={t.hoverBack} onChange={(e) => set({ ...t, hoverBack: e.target.checked })} />
            On a computer, a tee card shows the tee&apos;s other side
          </label>
        </Group>
        <Group title="Pattern" note="on the banner">
          <Choice options={PATTERNS} value={t.pattern} onPick={(v) => set({ ...t, pattern: v })} />
        </Group>
        <Group title="Moving effect" note="off for people who turn motion off">
          <Choice options={EFFECTS} value={t.effect} onPick={(v) => set({ ...t, effect: v })} />
        </Group>
      </>
    );
  }

  if (tab === "offer") {
    const o = t.offer;
    const setO = (k, v) => set({ ...t, offer: { ...o, [k]: v } });
    return (
      <Group title="Offer strip">
        <label className="ts-chk">
          <input type="checkbox" checked={t.on.offer} onChange={(e) => set({ ...t, on: { ...t.on, offer: e.target.checked } })} />
          Show the strip
        </label>
        <Field label="Words" value={o.text} onChange={(v) => setO("text", v)} max={80} hint="e.g. Mandala season offer · 10% off" />
        <div className="ts-two">
          <Field label="Coupon code" value={o.code} onChange={(v) => setO("code", v.toUpperCase())} hint="Make the coupon in Offers first." />
          <Field label="Ends on" type="date" value={o.ends} onChange={(v) => setO("ends", v)} />
        </div>
        <p className="ts-help">The strip shows the days left and hides itself after the end date.</p>
      </Group>
    );
  }

  if (tab === "tees") {
    return (
      <>
        <Group title="Spotlight tee" note="a big box on the page">
          <select className="ts-select" aria-label="Spotlight tee" value={t.spot} onChange={(e) => set({ ...t, spot: e.target.value, on: { ...t.on, spotlight: Boolean(e.target.value) || t.on.spotlight } })}>
            <option value="">No spotlight</option>
            {data.tees.map((x) => (
              <option key={x.slug} value={x.slug}>
                {x.name} ({x.style})
              </option>
            ))}
          </select>
          <p className="ts-help">Also used for the Tee page preview.</p>
        </Group>
        <Group title="Pin to the top" note={`${t.pinned.length} of 12`}>
          <div className="ts-tees">
            {data.tees.map((x) => {
              const on = t.pinned.includes(x.slug);
              return (
                <label key={x.slug} className={`ts-tee${on ? " on" : ""}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && t.pinned.length >= 12}
                    onChange={(e) => set({ ...t, pinned: e.target.checked ? [...t.pinned, x.slug] : t.pinned.filter((s) => s !== x.slug) })}
                  />
                  <img src={imageUrl(x.img, 200)} alt="" loading="lazy" />
                  <span>
                    {x.name}
                    <small>{x.style}</small>
                  </span>
                  {on && <em>{t.pinned.indexOf(x.slug) + 1}</em>}
                </label>
              );
            })}
          </div>
        </Group>
        <Group title="Default order">
          <Choice options={SORTS} value={t.sort} onPick={(v) => set({ ...t, sort: v })} />
          <p className="ts-help">Pinned tees come first until a customer picks another order.</p>
        </Group>
      </>
    );
  }

  if (tab === "where") {
    const whereSet = (k, v) => set({ ...t, where: { ...t.where, [k]: v } });
    return (
      <>
        <Group title="Use this theme on">
          <label className="ts-chk">
            <input type="checkbox" checked={t.where.page} onChange={(e) => whereSet("page", e.target.checked)} />
            The collection&apos;s page
          </label>
          <label className="ts-chk">
            <input type="checkbox" checked={t.where.home} onChange={(e) => whereSet("home", e.target.checked)} />
            Its card on the Shop home
          </label>
          <label className="ts-chk">
            <input type="checkbox" checked={t.where.tee} onChange={(e) => whereSet("tee", e.target.checked)} />
            Each tee&apos;s page (a strip in the theme at the top)
          </label>
          <p className="ts-help">See each one with the buttons above the preview: Collection page, Shop home, Tee page.</p>
        </Group>
        <Group title="Google & WhatsApp share">
          <Field label="Title" value={t.seo.title} onChange={(v) => set({ ...t, seo: { ...t.seo, title: v } })} max={70} />
          <Field label="Text" value={t.seo.desc} onChange={(v) => set({ ...t, seo: { ...t.seo, desc: v } })} area max={200} />
          <p className="ts-help">The banner is the share picture. After publishing, share this link (WhatsApp shows the banner, title and text):</p>
          <div className="ts-row">
            <code className="ts-link">{data.shareLink}</code>
            <button type="button" className="sm-btn" onClick={() => act("copy", data.shareLink)}>
              Copy
            </button>
          </div>
        </Group>
      </>
    );
  }

  // publish
  const checks = themeChecks(t);
  const others = data.others || [];
  return (
    <>
      <Group title="Page check" note={`${checks.filter((c) => c.ok).length} of ${checks.length} fine`}>
        <ul className="ts-checks">
          {checks.map((c) => (
            <li key={c.key} className={c.ok ? "ok" : "bad"}>
              <span>{c.text}</span>
              {!c.ok && (
                <button type="button" className="sm-btn" onClick={() => goTab(c.tab)}>
                  Fix
                </button>
              )}
            </li>
          ))}
        </ul>
      </Group>
      <Group title="When">
        <Choice options={{ now: "Publish now", dates: "On dates" }} value={schedule.mode} onPick={(v) => setSchedule({ ...schedule, mode: v })} />
        {schedule.mode === "dates" && (
          <>
            <div className="ts-row">
              {FESTIVALS.map((f) => (
                <button key={f.name} type="button" className="ts-chip" onClick={() => setSchedule({ mode: "dates", from: f.from, to: f.to })}>
                  {f.name}
                </button>
              ))}
            </div>
            <div className="ts-two">
              <Field label="From" type="date" value={schedule.from} onChange={(v) => setSchedule({ ...schedule, from: v })} />
              <Field label="Until" type="date" value={schedule.to} onChange={(v) => setSchedule({ ...schedule, to: v })} />
            </div>
            <p className="ts-help">The theme turns on and off by itself; after the end date the plain look comes back. Festival dates are examples — check them.</p>
          </>
        )}
        <div className="ts-row">
          <button type="button" className="sm-btn sm-btn-dark" onClick={() => act("publish")} disabled={Boolean(busy)}>
            {schedule.mode === "dates" ? "Publish on these dates" : "Publish now"}
          </button>
          {data.live && (
            <button type="button" className="sm-btn sm-btn-danger" onClick={() => act("plain")} disabled={Boolean(busy)}>
              Use the plain look
            </button>
          )}
        </div>
      </Group>
      <Group title="Earlier versions" note="Restore puts it in the draft; publish to show it">
        {data.versions.length ? (
          <div className="ts-vers">
            {data.versions.map((v, i) => (
              <div key={i}>
                <span>
                  {v.at} · {v.what}
                </span>
                <button type="button" className="sm-btn" onClick={() => act("restore", i)} disabled={Boolean(busy)}>
                  Restore
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="ts-help">Nothing published yet.</p>
        )}
      </Group>
      <Group title="Private preview link" note="open it on your phone before publishing">
        <div className="ts-row">
          <code className="ts-link">{data.previewLink}</code>
          <button type="button" className="sm-btn" onClick={() => act("copy", data.previewLink)}>
            Copy
          </button>
        </div>
      </Group>
      <Group title="Copy this theme to another collection">
        <div className="ts-row">
          <select className="ts-select" value={copyTo} onChange={(e) => setCopyTo(e.target.value)} aria-label="Collection to copy to">
            <option value="">Pick a collection…</option>
            {others.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="button" className="sm-btn" disabled={!copyTo || Boolean(busy)} onClick={() => act("copyTo", copyTo)}>
            Copy as its draft
          </button>
        </div>
      </Group>
      <Group title="Save as a ready-made look" note="shows on every collection's Start tab">
        <div className="ts-row">
          <input className="ts-input" value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Name, e.g. Ayyappa gold" maxLength={30} aria-label="Name of the look" />
          <button type="button" className="sm-btn" disabled={!tplName.trim() || Boolean(busy)} onClick={() => act("saveTemplate", tplName.trim())}>
            Save the look
          </button>
        </div>
      </Group>
    </>
  );
}

// the AI's 3 choices: tap one to use it (it becomes the draft; Undo brings the old one back)
function ChoicesBox({ choices, setChoices, set }) {
  if (!choices?.length) return null;
  return (
    <section className="ts-grp">
      <div className="ts-grp-t">
        <b>Pick one of the AI&apos;s choices</b>
        <button type="button" className="sm-btn sm-btn-link" onClick={() => setChoices(null)}>
          Close
        </button>
      </div>
      <div className="ts-choices">
        {choices.map((c, i) => {
          loadFont(c.theme.font);
          const p = c.theme.palette;
          return (
            <button key={i} type="button" className="ts-choice-card" style={{ background: p.bg, color: p.text, borderColor: p.accent }} onClick={() => set(c.theme)}>
              <small style={{ color: p.accent2 }}>{c.label || `Choice ${i + 1}`}</small>
              <b style={{ fontFamily: fontStack(c.theme.font) }}>{c.theme.words.headline}</b>
              <span style={{ color: p.muted }}>{c.theme.words.tagline}</span>
              <em style={{ background: p.accent, color: p.bg }}>{c.theme.words.button}</em>
            </button>
          );
        })}
      </div>
    </section>
  );
}
