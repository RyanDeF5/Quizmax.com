import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import {
  Button,
  Icon,
  ItemRow,
  LibraryTabs,
  Logo,
  Menu,
  Modal,
  SetList,
  Tool,
} from "./ui.jsx";
import { blockedLeave, go, id, routeFor, stopSpeaking, validSet } from "./core.js";
import { useLibraryActions } from "./actions.jsx";
import Solutions from "./Solutions.jsx";
import Deck, { GameTiles } from "./Deck.jsx";
import Editor from "./Editor.jsx";
import Practice from "./Practice.jsx";
import Games from "./Games.jsx";
import { Materials } from "./material.jsx";
import Rooms from "./Rooms.jsx";
import { aiStatus, cosine, embed } from "./ai.js";
import { pref, usePrefs } from "./prefs.js";
import Settings from "./Settings.jsx";
import { StatusPill } from "./status.jsx";
import "./style.css";
const nav = [
  ["home", "home", "Home"],
  ["flashcards", "library", "Your library"],
  ["notifications", "bell", "Notifications"],
  ["groups", "groups", "Study groups"],
  ["games", "games", "Games"],
];
const startHere = [
  ["create", "cards", "Flashcards"],
  ["guides", "guide", "Study Guides"],
  ["tests", "test", "Practice Tests"],
  ["podcasts", "podcast", "Podcasts"],
  ["solutions", "book", "Expert Solutions"],
];
const titles = {
  home: "Home",
  flashcards: "Your library",
  folders: "Folders",
  notifications: "Notifications",
  groups: "Study groups",
  games: "Games",
  guides: "Study Guides",
  tests: "Practice Tests",
  podcasts: "Podcasts",
  solutions: "Expert Solutions",
  activities: "Activity",
  create: "Create a flashcard set",
  settings: "Settings",
};
function getRoute() {
  try {
    return (location.hash.slice(1) || "/home")
      .split("/")
      .slice(1)
      .map(decodeURIComponent);
  } catch {
    return ["home"];
  }
}
// Theme comes from preferences: "system" follows the operating system. The
// avatar menu toggles light/dark; Settings offers all three.
function useTheme() {
  const [prefs, setPref] = usePrefs(),
    choice = prefs.theme,
    [dark, setDark] = useState(
      () => globalThis.document?.documentElement.dataset.theme === "dark",
    );
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const mode = choice === "system" ? (mq.matches ? "dark" : "light") : choice;
      document.documentElement.dataset.theme = mode;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", mode === "dark" ? "#0a092d" : "#ffffff");
      setDark(mode === "dark");
    };
    document.documentElement.classList.add("theme-switching");
    const t = setTimeout(() => document.documentElement.classList.remove("theme-switching"), 350);
    apply();
    mq.addEventListener("change", apply);
    return () => {
      clearTimeout(t);
      mq.removeEventListener("change", apply);
    };
  }, [choice]);
  return [dark, () => setPref("theme", dark ? "light" : "dark")];
}
const mastered = (get, set) =>
  set.cards.filter((c) => {
    const p = get("progress", set.id + ":" + c.id);
    return p?.masteryLevel === 2 || (p?.masteryLevel === undefined && p?.streak >= 2);
  }).length;
export default function App() {
  const { list, get, change, sync, backup, restore, notify } = useStudy(),
    sets = list("sets"),
    folders = list("folders");
  const [route, setRoute] = useState(getRoute),
    [settingsBack, setSettingsBack] = useState(null),
    // Phones: the sidebar is an overlay that closes after you pick a page.
    [side, setSide] = useState(false),
    [narrow, setNarrow] = useState(() => !!globalThis.matchMedia?.("(max-width: 780px)").matches),
    [prefs, setPref] = usePrefs(),
    [modal, show] = useState(""),
    [query, search] = useState(""),
    [focused, focus] = useState(false),
    [school, setSchool] = useState(""),
    [course, setCourse] = useState(""),
    [ai, setAi] = useState(null),
    [dark, toggleTheme] = useTheme();
  useEffect(() => {
    aiStatus().then(setAi);
    // speak() reports once when ElevenLabs is skipped and why.
    const voiceNote = (e) => notify(e.detail);
    addEventListener("quizmax-voice", voiceNote);
    return () => removeEventListener("quizmax-voice", voiceNote);
  }, []);
  const [page = "home", arg] = route,
    set = sets.find((s) => s.id === arg),
    // Desktop: open or closed only by the ☰ button, remembered between visits.
    sidebar = narrow ? side : prefs.sidebar,
    searchRef = useRef(),
    restoreRef = useRef();
  const actions = useLibraryActions();
  useEffect(() => {
    const mq = matchMedia("(max-width: 780px)"),
      update = () => setNarrow(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    let shown = location.hash;
    const onHash = () => {
      // Back/forward buttons: a page with unsaved work can hold the route.
      if (location.hash !== shown && blockedLeave(location.hash.slice(1) || "/home")) {
        history.pushState(null, "", shown);
        return;
      }
      // Settings opened from the editor links back to the set being made.
      if (!location.hash.startsWith("#/settings")) setSettingsBack(null);
      else if (/^#\/(create|edit)(\/|$)/.test(shown))
        setSettingsBack(shown.startsWith("#/create") ? "/create" : shown.slice(1));
      shown = location.hash;
      // Leaving a page cuts off anything being read aloud right away.
      stopSpeaking();
      setRoute(getRoute());
      show("");
      setSide(false);
      search("");
      focus(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    document.title =
      (set?.title || (page === "folder" ? arg : titles[page]) || "Study") +
      " | Quizmax";
  }, [page, arg, set?.title]);
  // Remember which sets were opened most recently for the home page.
  useEffect(() => {
    if (set && ["set", "learn", "test", "match", "blocks", "charms"].includes(page))
      change("recent", set.id, { id: set.id, at: Date.now() });
  }, [page, set?.id]);
  useEffect(() => {
    const close = (e) => {
      if (!searchRef.current?.contains(e.target)) focus(false);
    };
    const esc = (e) => {
      if (e.key === "Escape") {
        focus(false);
        setSide(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  function open(name) {
    if (name === "School and courses") {
      setSchool(get("profile", "school") || "");
      setCourse(get("profile", "course") || "");
    }
    show(name);
  }
  const needle = query.trim().toLowerCase();
  const filtered = sets.filter((s) =>
    (
      s.title +
      " " +
      (s.description || "") +
      " " +
      s.cards.map((c) => c.term + " " + c.definition).join(" ")
    )
      .toLowerCase()
      .includes(needle),
  );
  const libraryPages = ["flashcards", "folders", "folder", "search", "guides", "tests", "podcasts", "activities"];
  function sidebarButton([p, icon, label], i) {
    const active =
      label === "Your library" ? libraryPages.includes(page) : page === p;
    return (
      <button
        key={p + i}
        title={label}
        className={"nav-link " + (active ? "active" : "")}
        onClick={() => go("/" + p)}
      >
        <Icon name={icon} />
        <span>{label}</span>
        {p === "podcasts" && <small className="beta">Beta</small>}
      </button>
    );
  }
  const mainKey = page + "-" + (arg || "");
  if ((page === "learn" || page === "test") && set)
    return (
      <Practice key={mainKey} set={set} mode={page} />
    );
  function body() {
    if (page === "home") return <Home sets={sets} actions={actions} />;
    if (page === "create" || (page === "edit" && set))
      return (
        <Editor
          key={mainKey}
          setId={page === "edit" ? arg : undefined}
          aiFocus={page === "create" && arg === "ai"}
        />
      );
    if (page === "set" && set) return <Deck key={mainKey} set={set} />;
    if (["match", "blocks", "charms"].includes(page) && set)
      return <Games key={mainKey} mode={page} set={set} />;
    if (["podcasts", "guides", "tests", "lecture"].includes(page))
      return <Materials key={mainKey} kind={page} sourceSet={set} />;
    if (page === "groups" || page === "room")
      return (
        <Rooms
          key={mainKey}
          sourceSet={set}
          code={page === "room" ? arg : null}
        />
      );
    if (page === "solutions") return <Solutions />;
    if (page === "settings") return <Settings key={mainKey} section={arg} back={settingsBack} />;
    if (page === "games") return <GameLibrary sets={sets} />;
    if (["activities", "notifications"].includes(page))
      return <Activity notifications={page === "notifications"} sets={sets} />;
    if (["flashcards", "folders", "folder", "search"].includes(page))
      return <LibraryView key={mainKey} page={page} arg={arg} />;
    return (
      <main className="library page">
        <h1>Page unavailable</h1>
        <p>This set or page could not be found in your library.</p>
        <Button onClick={() => go("/flashcards")}>Open your library</Button>
      </main>
    );
  }
  const pinned = folders
    .filter((f) => f.pinned !== false)
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div
      className={
        "shell " +
        (sidebar ? "expanded" : "collapsed")
      }
    >
      <header className="top">
        <div className="brand-group">
          <Tool
            icon="menu"
            label={sidebar ? "Collapse menu" : "Expand menu"}
            onClick={() => (narrow ? setSide(!side) : setPref("sidebar", !prefs.sidebar))}
          />
          <button
            className="brand"
            title="Quizmax home"
            aria-label="Quizmax home"
            onClick={() => go("/home")}
          >
            <Logo />
          </button>
        </div>
        <div className="top-center">
        <div className="searchbox" ref={searchRef}>
          <Icon name="search" />
          <input
            placeholder={narrow ? "Search" : "Search your flashcards"}
            aria-label="Search your study library"
            value={query}
            onFocus={() => focus(true)}
            onChange={(e) => {
              search(e.target.value);
              focus(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && query.trim())
                go(routeFor("search", query.trim()));
            }}
          />
          {focused && (
            <div className="search-results">
              <p className="eyebrow">
                {query ? "Search results" : "Your flashcard sets"}
              </p>
              <SetList
                sets={filtered.slice(0, 6)}
                onOpen={(s) => go("/set/" + s.id)}
              />
            </div>
          )}
        </div>
        <StatusPill />
        </div>
        <div className="top-actions">
          <Button
            className="lecture-btn"
            icon="mic"
            onClick={() => go("/lecture")}
          >
            Record lecture
          </Button>
          <Menu
            label="Create"
            className="create-trigger"
            icon="plus"
            items={[
              { label: "Flashcard set", icon: "cards", onClick: () => go("/create") },
              { label: "Flashcard set with AI", icon: "spark", onClick: () => go("/create/ai") },
              { label: "Study guide", icon: "guide", onClick: () => go("/guides") },
              { label: "Practice test", icon: "test", onClick: () => go("/tests") },
              { label: "Podcast", icon: "podcast", onClick: () => go("/podcasts") },
              { label: "Lecture recording", icon: "mic", onClick: () => go("/lecture") },
              "divider",
              { label: "Folder", icon: "newfolder", onClick: () => actions.open("newFolder") },
              { label: "Study group", icon: "groups", onClick: () => go("/groups") },
            ]}
          />
          <Menu
            label="Your profile"
            trigger={
              <button className="avatar" aria-label="Open profile menu">
                Q
              </button>
            }
            items={[
              { heading: "Personal workspace · " + sync },
              {
                heading: ai?.chat
                  ? "AI ready · " + (ai.model || "").split("/").pop()
                  : ai
                    ? "AI model offline"
                    : "Checking AI…",
              },
              { label: "Your library", icon: "library", onClick: () => go("/flashcards") },
              { label: "Folders", icon: "folder", onClick: () => go("/folders") },
              { label: "Activity", icon: "activity", onClick: () => go("/activities") },
              "divider",
              {
                label: "Dark mode",
                icon: dark ? "moon" : "sun",
                checked: dark,
                keepFocus: true,
                onClick: toggleTheme,
              },
              { label: "Settings", icon: "settings", onClick: () => go("/settings") },
              { label: "Voices", icon: "volume", onClick: () => go("/settings/voices") },
              { label: "School and courses", icon: "school", onClick: () => open("School and courses") },
              "divider",
              { label: "Export library", icon: "download", onClick: backup },
              { label: "Restore backup", icon: "upload", onClick: () => restoreRef.current.click() },
            ]}
          />
          <input
            hidden
            type="file"
            accept=".json"
            ref={restoreRef}
            onChange={async (e) => {
              const file = e.target.files[0];
              e.target.value = "";
              if (!file) return;
              try {
                await restore(file);
              } catch (x) {
                notify(x.message);
              }
            }}
          />
        </div>
      </header>
      {sidebar && (
        <button
          className="side-scrim"
          aria-label="Close sidebar"
          onClick={() => setSide(false)}
        />
      )}
      <aside className="sidebar">
        <nav>
          {nav.map(sidebarButton)}
          <hr />
          <p>Your folders</p>
          {pinned.map((f) => (
            <div className="side-item" key={f.name}>
              <button
                className={"nav-link " + (page === "folder" && arg === f.name ? "active" : "")}
                title={f.name}
                onClick={() => go(routeFor("folder", f.name))}
              >
                <Icon name="folder" />
                <span>{f.name}</span>
              </button>
              <Menu label={"Options for " + f.name} items={actions.folderMenu(f)} />
            </div>
          ))}
          <button
            className="nav-link"
            title="New folder"
            onClick={() => actions.open("newFolder")}
          >
            <Icon name="plus" />
            <span>New folder</span>
          </button>
          <hr />
          <p>Start here</p>
          {startHere.map(sidebarButton)}
          <hr />
          {sidebarButton(["settings", "settings", "Settings"], 0)}
        </nav>
      </aside>
      <div className="body-area">{body()}</div>
      {actions.dialogs}
      {modal === "School and courses" && (
        <Modal title="School and courses" close={() => show("")}>
          <div className="stack">
            <label className="form-label">
              School
              <input value={school} onChange={(e) => setSchool(e.target.value)} />
            </label>
            <label className="form-label">
              Courses
              <input
                value={course}
                placeholder="Separate with commas"
                onChange={(e) => setCourse(e.target.value)}
              />
            </label>
            <Button
              kind="primary"
              onClick={() => {
                change("profile", "school", school);
                change("profile", "course", course);
                show("");
              }}
            >
              Save changes
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Home({ sets, actions }) {
  const { list, get } = useStudy(),
    folders = list("folders");
  const seen = Object.fromEntries(list("recent").map((r) => [r.id, r.at]));
  const recents = sets
    .filter((s) => seen[s.id])
    .sort((a, b) => seen[b.id] - seen[a.id]);
  const latest = recents[0];
  if (!sets.length)
    return (
      <main className="home page">
        <section className="empty-home">
          <span className="section-symbol">
            <Icon name="cards" />
          </span>
          <h1>Welcome to Quizmax</h1>
          <p className="muted">Create a flashcard set to start studying.</p>
          <Button kind="primary" icon="plus" onClick={() => go("/create")}>
            Create a flashcard set
          </Button>
        </section>
      </main>
    );
  const done = latest ? mastered(get, latest) : 0;
  return (
    <main className="home page">
      {latest && (
        <section className="home-section">
          <h2 className="home-heading">Jump back in</h2>
          <div className="jump-card">
            <div className="jump-text">
              <small>Flashcard set · {latest.cards.length} terms</small>
              <h3>{latest.title}</h3>
              <div className="jump-progress">
                <div className="mastery-track">
                  <i style={{ width: (done / latest.cards.length) * 100 + "%" }} />
                </div>
                <span>
                  {done} / {latest.cards.length} mastered
                </span>
              </div>
            </div>
            <div className="row">
              <Button onClick={() => go("/set/" + latest.id)}>Flashcards</Button>
              <Button kind="primary" icon="target" onClick={() => go("/learn/" + latest.id)}>
                {done ? "Continue learning" : "Start learning"}
              </Button>
            </div>
          </div>
        </section>
      )}
      {recents.length > 0 && (
        <section className="home-section">
          <h2 className="home-heading">Recents</h2>
          <div className="recent-grid">
            {recents.slice(0, 6).map((s) => (
              <ItemRow
                key={s.id}
                title={s.title}
                meta={"Flashcard set · " + s.cards.length + " terms"}
                onOpen={() => go("/set/" + s.id)}
                menu={actions.setMenu(s, { hideRecent: true })}
              />
            ))}
          </div>
        </section>
      )}
      <section className="home-section">
        <div className="row between">
          <h2 className="home-heading">Your flashcard sets</h2>
          <Button kind="text" onClick={() => go("/flashcards")}>
            View all
          </Button>
        </div>
        <div className="shelf">
          {sets.slice(0, 6).map((s) => (
            <article className="shelf-card" key={s.id}>
              <button className="shelf-open" onClick={() => go("/set/" + s.id)}>
                <h3>{s.title}</h3>
                <span className="term-pill">{s.cards.length} terms</span>
                <span className="shelf-foot">
                  <span className="mini-avatar">Q</span>
                  {s.folder || "Your set"}
                </span>
              </button>
              <Menu label={"Options for " + s.title} items={actions.setMenu(s)} />
            </article>
          ))}
        </div>
      </section>
      {folders.length > 0 && (
        <section className="home-section">
          <h2 className="home-heading">Your folders</h2>
          <div className="recent-grid">
            {folders.map((f) => (
              <ItemRow
                key={f.name}
                icon="folder"
                title={f.name}
                meta={sets.filter((s) => s.folder === f.name).length + " sets"}
                onOpen={() => go(routeFor("folder", f.name))}
                menu={actions.folderMenu(f)}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
function LibraryView({ page, arg }) {
  const { list, get, change, notify } = useStudy(),
    sets = list("sets"),
    folders = list("folders"),
    actions = useLibraryActions(),
    [filter, setFilter] = useState(""),
    [only, bookmarked] = useState(false),
    [order, setOrder] = useState("Recent");
  const file = useRef();
  const isFolder = page === "folder",
    folder = isFolder && folders.find((f) => f.name === arg),
    query = page === "search" ? arg : filter;
  const seen = Object.fromEntries(list("recent").map((r) => [r.id, r.at]));
  const filtered = sets
    .filter(
      (s) =>
        (!isFolder || s.folder === arg) &&
        (!only || get("bookmarks", s.id)) &&
        (
          s.title +
          " " +
          (s.description || "") +
          " " +
          s.cards.map((c) => c.term + " " + c.definition).join(" ")
        )
          .toLowerCase()
          .includes((query || "").toLowerCase()),
    )
    .sort((a, b) =>
      order === "Alphabetical"
        ? a.title.localeCompare(b.title)
        : order === "Most terms"
          ? b.cards.length - a.cards.length
          : (seen[b.id] || 0) - (seen[a.id] || 0),
    );
  async function importSet(e) {
    try {
      const s = JSON.parse(await e.target.files[0].text());
      if (!validSet(s)) throw Error("Choose a Quizmax set exported as JSON.");
      const newSet = { ...s, id: id(), cards: s.cards.map((c) => ({ ...c })) };
      if (isFolder) newSet.folder = arg;
      if (newSet.folder && !get("folders", newSet.folder))
        change("folders", newSet.folder, { name: newSet.folder });
      change("sets", newSet.id, newSet);
      go("/set/" + newSet.id);
    } catch (x) {
      notify(x.message);
    }
    e.target.value = "";
  }
  const menuFor = (s) => [
    ...actions.setMenu(s),
    isFolder && "divider",
    isFolder && {
      label: "Remove from this folder",
      icon: "close",
      onClick: () => change("sets", s.id, { ...s, folder: "" }),
    },
  ];
  if (isFolder && !folder)
    return (
      <main className="library page">
        <h1>Folder not found</h1>
        <p>It may have been renamed or deleted.</p>
        <Button onClick={() => go("/folders")}>All folders</Button>
      </main>
    );
  return (
    <main className="library page">
      {isFolder ? (
        <div className="folder-head">
          <span className="section-symbol">
            <Icon name="folder" />
          </span>
          <div>
            <p className="eyebrow">Folder · {filtered.length} sets</p>
            <h1>{arg}</h1>
          </div>
          <div className="row">
            <Button icon="plus" onClick={() => actions.open("manage", folder)}>
              Add sets
            </Button>
            <Menu label="Folder options" items={actions.folderMenu(folder)} />
          </div>
        </div>
      ) : (
        <>
          <div className="row between wrap">
            <h1>{page === "search" ? "Search results" : "Your library"}</h1>
            <Button
              kind="primary"
              icon="plus"
              onClick={() =>
                page === "folders" ? actions.open("newFolder") : go("/create")
              }
            >
              {page === "folders" ? "New folder" : "Create set"}
            </Button>
          </div>
          {page !== "search" && <LibraryTabs current={page} />}
        </>
      )}
      {page === "folders" ? (
        folders.length ? (
          <div className="set-list">
            {folders.map((f) => (
              <ItemRow
                key={f.name}
                icon="folder"
                title={f.name}
                meta={sets.filter((s) => s.folder === f.name).length + " sets"}
                onOpen={() => go(routeFor("folder", f.name))}
                menu={actions.folderMenu(f)}
              />
            ))}
          </div>
        ) : (
          <p className="muted">Folders keep related sets together. Create one to get started.</p>
        )
      ) : (
        <>
          <div className="row wrap list-bar">
            {page === "search" ? (
              <b>Results for “{arg}”</b>
            ) : (
              <input
                placeholder="Filter sets"
                aria-label="Filter sets"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            )}
            <Menu
              label="Sort sets"
              trigger={
                <button className="btn">
                  {order} <Icon name="down" size={16} />
                </button>
              }
              align="start"
              items={["Recent", "Alphabetical", "Most terms"].map((o) => ({
                label: o,
                icon: o === order ? "check" : undefined,
                onClick: () => setOrder(o),
              }))}
            />
            <Button
              icon="bookmark"
              kind={only ? "tint" : ""}
              aria-pressed={only}
              onClick={() => bookmarked(!only)}
            >
              Bookmarked
            </Button>
            <Button icon="upload" onClick={() => file.current.click()}>
              Import set
            </Button>
            <input
              hidden
              type="file"
              ref={file}
              accept=".json"
              onChange={importSet}
            />
          </div>
          <SetList
            sets={filtered}
            onOpen={(s) => go("/set/" + s.id)}
            menuFor={menuFor}
          />
          {page === "search" && pref("meaningSearch") && (
            <MeaningResults query={arg} sets={sets} />
          )}
        </>
      )}
      {actions.dialogs}
    </main>
  );
}
// Cards whose meaning matches the search, found with the embedding model, so
// "car" also finds "automobile" and "το αυτοκίνητο".
function MeaningResults({ query, sets }) {
  const [hits, setHits] = useState(null);
  const signature = sets.map((s) => s.id + ":" + s.cards.length).join(",");
  useEffect(() => {
    let live = true;
    const cards = sets.flatMap((s) =>
      s.cards.map((c) => ({ s, c, text: "title: none | text: " + c.term + " — " + c.definition })),
    );
    if (!query?.trim() || !cards.length) return;
    setHits(undefined);
    embed(["task: search result | query: " + query, ...cards.map((x) => x.text)]).then(([q, ...vectors]) => {
      if (!live) return;
      if (!q) return setHits(null);
      const scored = cards
        .map((x, i) => ({ ...x, score: cosine(q, vectors[i]) }))
        .sort((a, b) => b.score - a.score);
      const best = scored[0]?.score || 0;
      setHits(scored.filter((x) => x.score >= Math.max(0.33, best - 0.3)).slice(0, 8));
    });
    return () => {
      live = false;
    };
  }, [query, signature]);
  if (hits === null) return null;
  return (
    <section className="meaning-results">
      <h2>
        <Icon name="spark" /> Cards related by meaning
      </h2>
      {hits === undefined ? (
        <p className="muted">Searching by meaning…</p>
      ) : hits.length ? (
        hits.map(({ s, c }) => (
          <button key={s.id + c.id} className="meaning-hit" onClick={() => go("/set/" + s.id)}>
            <strong>{c.term}</strong>
            <span>{c.definition}</span>
            <small>{s.title}</small>
          </button>
        ))
      ) : (
        <p className="muted">No cards with a similar meaning.</p>
      )}
    </section>
  );
}
function GameLibrary({ sets }) {
  const [sid, select] = useState(sets[0]?.id);
  return (
    <main className="library page">
      <p className="eyebrow">Activities</p>
      <h1>Games</h1>
      {sid ? (
        <>
          <label className="form-label">
            Play with a set
            <select value={sid} onChange={(e) => select(e.target.value)}>
              {sets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
          <GameTiles onChoose={(g) => go("/" + g + "/" + sid)} />
        </>
      ) : (
        <Button onClick={() => go("/create")}>Create your first set</Button>
      )}
    </main>
  );
}
function Activity({ notifications, sets }) {
  const { list } = useStudy(),
    history = list("history").sort((a, b) => b.at - a.at),
    due = list("progress").filter((p) => p.due && p.due <= Date.now());
  return (
    <main className="library page">
      <h1>{notifications ? "Notifications" : "Your library"}</h1>
      {!notifications && <LibraryTabs current="activities" />}
      {notifications ? (
        due.length ? (
          sets
            .filter((s) => due.some((p) => p.setId === s.id))
            .map((s) => (
              <ItemRow
                key={s.id}
                icon="clock"
                title={"Cards due for review · " + s.title}
                onOpen={() => go("/set/" + s.id)}
              />
            ))
        ) : (
          <p className="muted">
            You’re all caught up. When flashcards are due for review, they’ll
            appear here.
          </p>
        )
      ) : history.length ? (
        history.map((h) => (
          <div className="set-item" key={h.id}>
            <span className="set-icon">
              <Icon name="activity" />
            </span>
            <span>
              <strong>
                {h.mode} ·{" "}
                {sets.find((s) => s.id === h.setId)?.title || "Archived set"}
              </strong>
              <small>
                {h.detail} · {new Date(h.at).toLocaleString()}
              </small>
            </span>
          </div>
        ))
      ) : (
        <p className="muted">
          Complete a Learn session, test, or game to see your activity here.
        </p>
      )}
    </main>
  );
}
