// Admin → Shop your IDENTEE → Collection themes (1 Dec 2026)
//
// Each Shop your IDENTEE collection (Ayyappa, GTA, …) can have its own look: colours, font, banner, words, sections,
// offer strip, spotlight and pinned tees. The admin starts from a ready-made look or lets the AI make one from the
// collection's tees, changes anything, sees the REAL shop page change as they work (ThemePreview.jsx), and publishes —
// now or on festival dates. The draft saves by itself; customers only see what is published.
// Server: controllers/shopThemeController.js · the shop draws it: components/shop/theme/ · the tabs: ThemeTabs.jsx
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import studioService from "../../../services/studioService";
import { imageUrl } from "../../../utils/imageUrl";
import { shopHref } from "../../../utils/siteUrls";
import { loadFont, themeChecks } from "../../../utils/themeLook";
import ThemePreview from "./ThemePreview";
import { ThemeTab } from "./ThemeTabs";
import { TABS } from "./themeTabsList";
import "../shopManage.css";
import "./themeStudio.css";

const BACKEND_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const apiError = (err) => err?.response?.data?.message || err?.message || "That didn't work. Please try again.";
const STATE = { none: "Plain look", draft: "Draft, not live", live: "Live", scheduled: "Waiting for its dates" };
const absolute = (path) => new URL(shopHref(path), window.location.origin).href;

export default function ThemeStudioPage() {
  const [params, setParams] = useSearchParams();
  const key = params.get("c") || "";
  const [list, setList] = useState(null);
  const [error, setError] = useState("");

  const loadList = useCallback(
    () =>
      studioService
        .themes()
        .then((d) => setList(d.collections))
        .catch((err) => setError(apiError(err))),
    [],
  );
  useEffect(() => {
    loadList();
  }, [loadList, key]);

  if (key) return <Editor key={key} colKey={key} list={list || []} onBack={() => setParams({})} />;
  if (error && !list) return <p className="sm-error">{error}</p>;
  if (!list) return <p className="sm-note">Loading the collections…</p>;
  return (
    <div className="sm-page">
      <header className="sm-head">
        <p className="sm-kicker">Shop your IDENTEE</p>
        <h1>Collection themes</h1>
        <p className="sm-lead">
          Give a collection its own look — colours, font, banner, words, an offer strip, a spotlight tee. Start from a ready-made look or let the AI make one
          from the collection&apos;s tees. You see the real shop page as you change it; customers see it only when you publish.
        </p>
      </header>
      {!list.length && <p className="sm-note">No collections in the shop yet. Add tees in <Link to="/admin/shop-add-many">Add many tees</Link> first.</p>}
      <div className="ts-cols">
        {list.map((c) => (
          <button key={c.key} type="button" className="ts-col" onClick={() => setParams({ c: c.key })}>
            <span className="ts-col-pic">{c.photo ? <img src={imageUrl(c.photo, 400)} alt="" loading="lazy" /> : null}</span>
            <span className="ts-col-body">
              <b>{c.name}</b>
              <small>
                {c.count} design{c.count === 1 ? "" : "s"}
              </small>
              <span className={`ts-pill ${c.state}`}>
                {STATE[c.state]}
                {c.state === "scheduled" && c.schedule?.from ? ` (${c.schedule.from} → ${c.schedule.to})` : ""}
              </span>
              {c.colours && (
                <span className="ts-sw" aria-hidden="true">
                  {Object.values(c.colours).map((x, i) => (
                    <i key={i} style={{ background: x }} />
                  ))}
                </span>
              )}
            </span>
            <span className="ts-col-go">{c.state === "none" ? "Make a theme →" : "Open →"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// --- one collection's theme ---
function Editor({ colKey, list, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [theme, setThemeState] = useState(null);
  const [hist, setHist] = useState({ list: [], i: -1 }); // the undo list (each a saved copy of the theme)
  const histAt = useRef(0);
  const [schedule, setSchedule] = useState({ mode: "now", from: "", to: "" });
  const [tab, setTab] = useState("start");
  const [simple, setSimple] = useState(true);
  const [view, setView] = useState("collection");
  const [screen, setScreen] = useState(() => (window.innerWidth < 900 ? "phone" : "laptop"));
  const [pane, setPane] = useState("settings"); // phones: one column at a time
  const [busy, setBusy] = useState("");
  const [choices, setChoices] = useState(null);
  const [saveState, setSaveState] = useState("saved"); // saved | waiting | saving | failed
  const saveTimer = useRef(0);
  const latest = useRef(null);

  // load
  useEffect(() => {
    let alive = true;
    studioService
      .theme(colKey)
      .then(async (d) => {
        if (!alive) return;
        setData(d);
        setThemeState(d.draft);
        latest.current = d.draft;
        setHist({ list: [JSON.stringify(d.draft)], i: 0 });
        setSchedule(d.schedule);
        if (d.newTees > 0) setTab("ai");
        if (!d.previewToken) {
          const r = await studioService.themePreviewLink(colKey, d.draft).catch(() => null);
          if (alive && r?.previewToken) setData((x) => ({ ...x, previewToken: r.previewToken }));
        }
      })
      .catch((err) => alive && setError(apiError(err)));
    return () => {
      alive = false;
    };
  }, [colKey]);

  // the draft saves itself a moment after each change
  // (14 Dec 2026) one save at a time: a save asked for while one is on its way runs right after it, with the
  // newest draft. Two saves used to go out together, and if the older one reached the server last, the
  // draft went back to the older state.
  const inFlight = useRef(null);
  const again = useRef(false);
  const saveNow = useCallback(async () => {
    clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    if (!latest.current) return;
    if (inFlight.current) {
      again.current = true;
      return inFlight.current;
    }
    setSaveState("saving");
    const job = (async () => {
      try {
        do {
          again.current = false;
          await studioService.saveTheme(colKey, latest.current);
        } while (again.current);
        setSaveState(saveTimer.current ? "waiting" : "saved");
      } catch (err) {
        setSaveState("failed");
        toast.error(`The draft didn't save: ${apiError(err)}`);
      } finally {
        inFlight.current = null;
      }
    })();
    inFlight.current = job;
    return job;
  }, [colKey]);
  const saveSoon = useCallback(() => {
    clearTimeout(saveTimer.current);
    setSaveState("waiting");
    saveTimer.current = setTimeout(saveNow, 1200);
  }, [saveNow]);
  // leaving the page: save what is waiting
  useEffect(
    () => () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        studioService.saveTheme(colKey, latest.current).catch(() => {});
      }
    },
    [colKey],
  );

  // every change: the draft, the undo list (quick changes — a colour being dragged — count as one), the save
  const set = useCallback(
    (t) => {
      latest.current = t;
      setThemeState(t);
      const j = JSON.stringify(t);
      const now = performance.now();
      const quick = now - histAt.current < 600;
      histAt.current = now;
      setHist((h) => {
        if (h.list[h.i] === j) return h;
        if (quick && h.i > 0) return { list: [...h.list.slice(0, h.i), j], i: h.i };
        const list = [...h.list.slice(0, h.i + 1), j].slice(-60);
        return { list, i: list.length - 1 };
      });
      saveSoon();
    },
    [saveSoon],
  );
  const stepHist = useCallback(
    (d) => {
      const i = hist.i + d;
      if (i < 0 || i >= hist.list.length) return;
      histAt.current = 0;
      const t = JSON.parse(hist.list[i]);
      latest.current = t;
      setThemeState(t);
      setHist({ list: hist.list, i });
      saveSoon();
    },
    [hist, saveSoon],
  );
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      const typing = /^(INPUT|TEXTAREA)$/.test(e.target?.tagName || "") && !/^(color|range|checkbox|radio|file)$/.test(e.target.type || "");
      if (typing) return; // a text box keeps its own undo
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        stepHist(-1);
      } else if (k === "y" || (k === "z" && e.shiftKey)) {
        e.preventDefault();
        stepHist(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepHist]);

  useEffect(() => {
    if (theme?.font) loadFont(theme.font);
  }, [theme?.font]);

  // what the preview frame gets: the draft + the spotlight tee's picture
  const previewTheme = useMemo(() => (theme && data ? { ...theme, spotTee: theme.spot ? data.tees.find((x) => x.slug === theme.spot) || null : null } : null), [theme, data]);

  if (error && !data) {
    return (
      <div className="sm-page">
        <button type="button" className="sm-btn sm-btn-link" onClick={onBack}>
          ← All collections
        </button>
        <p className="sm-error">{error}</p>
      </div>
    );
  }
  if (!data || !theme) return <p className="sm-note">Loading the theme…</p>;

  const checks = themeChecks(theme);
  const hardBad = checks.filter((c) => c.hard && !c.ok);
  const h = hist;
  // open a tab (one only in All settings switches to All settings)
  const goTab = (t) => {
    if (!TABS.find((x) => x[0] === t)?.[2]) setSimple(false);
    setTab(t);
  };
  const tabs = TABS.filter((x) => !simple || x[2]);
  const teeSlug = theme.spot || data.tees[0]?.slug || "";
  const state = data.live ? (data.showing ? "live" : "scheduled") : data.hasDraft ? "draft" : "none";
  const extra = {
    ...data,
    others: list.filter((c) => c.key !== colKey),
    shareLink: `${BACKEND_URL}/api/shop/themes/share/${colKey}`,
    previewLink: data.previewToken ? absolute(`/ready-made/${colKey}?themePreview=${data.previewToken}`) : "…",
  };

  const run = async (label, fn) => {
    setBusy(label);
    try {
      return await fn();
    } catch (err) {
      toast.error(apiError(err));
      return null;
    } finally {
      setBusy("");
    }
  };
  const fromServer = (d) => {
    setData((x) => ({ ...x, ...d, previewToken: d.previewToken || x.previewToken }));
    setSchedule(d.schedule);
  };

  const ai = (body) =>
    run(body.mode === "three" ? "The AI is making 3 choices…" : body.mode === "all" || body.mode === "banner" ? "The AI is looking at the tees and drawing a banner (up to a minute)…" : "The AI is working…", async () => {
      // (14 Dec 2026) a change still waiting is saved first. The timer used to be only cleared, so when the AI
      // then failed, that change was never saved ("Changes…" until the next edit or leaving the page).
      if (saveTimer.current) await saveNow();
      const r = await studioService.aiTheme(colKey, { ...body, theme: latest.current });
      if (r.choices) {
        setChoices(r.choices);
        r.choices.forEach((c) => loadFont(c.theme.font));
      } else if (r.theme) {
        set(r.theme);
        if (body.mode === "all") setData((x) => ({ ...x, newTees: 0, aiLook: { palette: r.theme.palette, font: r.theme.font, pattern: r.theme.pattern, card: r.theme.card, effect: r.theme.effect } }));
      }
      toast.success(`Done${r.cost ? ` · cost about ₹${r.cost}` : ""}. Undo brings the old one back.`);
    });

  const act = async (what, arg) => {
    if (what === "copy") {
      try {
        await navigator.clipboard.writeText(arg);
        toast.success("Link copied");
      } catch {
        toast.info(arg);
      }
      return;
    }
    if (what === "keepTheme") return run("Saving…", async () => setData({ ...data, ...(await studioService.keepTheme(colKey)) }));
    if (what === "deleteTemplate") {
      if (!window.confirm(`Delete the saved look “${data.templates[arg]?.name}”? (Themes already using it keep their colours.)`)) return;
      return run("Deleting…", async () => setData({ ...data, ...(await studioService.deleteThemeTemplate(arg)) }));
    }
    if (what === "saveTemplate") {
      return run("Saving the look…", async () => {
        setData({ ...data, ...(await studioService.saveThemeTemplate(arg, latest.current)) });
        toast.success(`Saved “${arg}”. It is on every collection's Start tab.`);
      });
    }
    if (what === "uploadBanner") {
      return run("Uploading the banner…", async () => {
        const r = await studioService.uploadThemeBanner(colKey, arg);
        set({ ...latest.current, banner: { ...latest.current.banner, uploadUrl: r.url, src: "upload" } });
      });
    }
    if (what === "publish") {
      if (hardBad.length) {
        toast.error(hardBad[0].text);
        goTab(hardBad[0].tab);
        return;
      }
      const soft = checks.filter((c) => !c.ok);
      const ask =
        schedule.mode === "dates"
          ? `Publish the ${data.name} theme for ${schedule.from || "?"} → ${schedule.to || "?"}? Customers see it on those dates.`
          : `Publish the ${data.name} theme now? Customers see it within a minute.`;
      if (!window.confirm(soft.length ? `${ask}\n\nStill to look at:\n• ${soft.map((c) => c.text).join("\n• ")}` : ask)) return;
      return run("Publishing…", async () => {
        clearTimeout(saveTimer.current);
        fromServer(await studioService.publishTheme(colKey, latest.current, schedule));
        setSaveState("saved");
        toast.success(schedule.mode === "dates" ? "Published for those dates. On those days customers see it (a change can take a minute to show)." :"Published. Customers see it within a minute.");
      });
    }
    if (what === "plain") {
      if (!window.confirm(`Show the plain look on ${data.name} again? The theme stays here as a draft to publish later.`)) return;
      return run("Changing…", async () => {
        fromServer(await studioService.plainTheme(colKey));
        toast.success("Customers see the plain look again.");
      });
    }
    if (what === "restore") {
      if (!window.confirm("Put this version in the draft? (Your current draft can come back with Undo.) Publish to show it to customers.")) return;
      return run("Restoring…", async () => {
        const d = await studioService.restoreTheme(colKey, arg);
        fromServer(d);
        set(d.draft);
        toast.success("That version is in the draft now.");
      });
    }
    if (what === "copyTo") {
      const to = list.find((c) => c.key === arg);
      if (!window.confirm(`Copy this theme to ${to?.name} as its draft? Its own draft (if any) is replaced; what customers see there doesn't change until you publish it.`)) return;
      return run("Copying…", async () => {
        const r = await studioService.copyTheme(colKey, arg, latest.current);
        toast.success(`Copied to ${r.to} as a draft. Its spotlight and pinned tees start empty.`);
      });
    }
  };

  const whereNote =
    view === "home" && !theme.where.home
      ? "The Shop home shows this collection's plain card: tick “Its card on the Shop home” in Where it shows."
      : view === "tee" && !theme.where.tee
        ? "Tee pages don't show the theme yet: tick “Each tee's page” in Where it shows."
        : view === "collection" && !theme.where.page
          ? "The collection page shows the plain look: tick “The collection's page” in Where it shows."
          : "";

  return (
    <div className="sm-page ts-page">
      <header className="ts-bar">
        <button type="button" className="sm-btn sm-btn-link" onClick={onBack}>
          ← All collections
        </button>
        <div className="ts-bar-name">
          <b>{data.name}</b>
          <span className={`ts-pill ${state}`}>{STATE[state]}</span>
          <small className={`ts-save ${saveState}`} aria-live="polite">
            {saveState === "saved" ? "Draft saved" : saveState === "saving" ? "Saving…" : saveState === "waiting" ? "Changes…" : "Not saved"}
          </small>
        </div>
        <span className="sm-gap" />
        <div className="ts-bar-acts">
          <button type="button" className="sm-btn" onClick={() => stepHist(-1)} disabled={h.i <= 0} title="Undo (Ctrl+Z)">
            ↶ Undo
          </button>
          <button type="button" className="sm-btn" onClick={() => stepHist(1)} disabled={h.i >= h.list.length - 1} title="Redo (Ctrl+Y)">
            ↷ Redo
          </button>
          <span className="ts-seg" role="group" aria-label="How many settings">
            <button
              type="button"
              aria-pressed={simple}
              onClick={() => {
                setSimple(true);
                if (!TABS.find((x) => x[0] === tab)?.[2]) setTab("start");
              }}
            >
              Simple
            </button>
            <button type="button" aria-pressed={!simple} onClick={() => setSimple(false)}>
              All settings
            </button>
          </span>
          <button type="button" className="sm-btn sm-btn-dark" onClick={() => setTab("publish")}>
            Publish{hardBad.length ? " ⚠" : ""}
          </button>
        </div>
      </header>

      {busy && (
        <div className="ts-busy" role="status">
          <span className="ts-spin" aria-hidden="true" /> {busy}
        </div>
      )}

      <div className="ts-seg ts-panes" role="group" aria-label="Show">
        <button type="button" aria-pressed={pane === "settings"} onClick={() => setPane("settings")}>
          Settings
        </button>
        <button type="button" aria-pressed={pane === "preview"} onClick={() => setPane("preview")}>
          Preview
        </button>
      </div>

      <div className={`ts-layout show-${pane}`}>
        <div className="ts-side">
          <nav className="ts-tabs" aria-label="Theme settings">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}>
                {label}
                {k === "ai" && data.newTees > 0 ? <i className="ts-dot" aria-label="new tees" /> : null}
                {k === "publish" && checks.some((c) => !c.ok) ? <em>{checks.filter((c) => !c.ok).length}</em> : null}
              </button>
            ))}
          </nav>
          <div className="ts-panel">
            <ThemeTab
              tab={tab}
              theme={theme}
              set={set}
              data={extra}
              ai={ai}
              busy={busy}
              act={act}
              goTab={goTab}
              schedule={schedule}
              setSchedule={setSchedule}
              choices={choices}
              setChoices={setChoices}
            />
          </div>
        </div>

        <div className="ts-main">
          <div className="ts-viewbar">
            <span className="ts-seg" role="group" aria-label="Which page">
              {[
                ["collection", "Collection page"],
                ["home", "Shop home"],
                ["tee", "Tee page"],
                ["compare", "Before / after"],
              ].map(([k, l]) => (
                <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} disabled={k === "tee" && !teeSlug}>
                  {l}
                </button>
              ))}
            </span>
            <span className="ts-seg" role="group" aria-label="Screen">
              <button type="button" aria-pressed={screen === "laptop"} onClick={() => setScreen("laptop")}>
                💻 Laptop
              </button>
              <button type="button" aria-pressed={screen === "phone"} onClick={() => setScreen("phone")}>
                📱 Phone
              </button>
            </span>
          </div>
          {whereNote && <p className="ts-where-note">{whereNote}</p>}
          <ThemePreview collection={colKey} theme={previewTheme} token={data.previewToken} view={view} screen={screen} teeSlug={teeSlug} />
          <p className="ts-help">This is the real shop page with your draft. Customers still see {data.live ? "the published theme" : "the plain look"} until you publish.</p>
        </div>
      </div>
    </div>
  );
}
