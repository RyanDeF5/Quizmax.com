import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import {
  Button,
  Icon,
  LeaderArt,
  Logo,
  Modal,
  PlayerArt,
  SetList,
  Tool,
} from "./ui.jsx";
import { download, go, id, routeFor, validSet } from "./core.js";
import Solutions from "./Solutions.jsx";
import Deck, { GameTiles } from "./Deck.jsx";
import Editor from "./Editor.jsx";
import Practice from "./Practice.jsx";
import Games from "./Games.jsx";
import { Materials, generate } from "./material.jsx";
import Rooms from "./Rooms.jsx";
import "./style.css";
const nav = [
  ["home", "home", "Home"],
  ["groups", "groups", "Study groups"],
  ["games", "games", "Games"],
  ["notifications", "bell", "Notifications"],
];
const library = [
  ["flashcards", "cards", "Flashcards"],
  ["activities", "activity", "Activities"],
  ["folders", "folder", "Folders"],
  ["podcasts", "podcast", "Podcasts"],
  ["tests", "test", "Practice Tests"],
  ["guides", "guide", "Study Guides"],
  ["solutions", "book", "Expert Solutions"],
];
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
export default function App() {
  const { list, get, change, notify, sync, backup, restore } = useStudy(),
    sets = list("sets"),
    folders = list("folders");
  const [route, setRoute] = useState(getRoute),
    [side, setSide] = useState(null),
    [banner, setBanner] = useState(() => !get("preferences", "bannerHidden")),
    [modal, show] = useState(""),
    [menu, setMenu] = useState(""),
    [query, search] = useState(""),
    [focused, focus] = useState(false),
    [folderName, setFolder] = useState(""),
    [school, setSchool] = useState(""),
    [course, setCourse] = useState(""),
    [ask, setAsk] = useState(""),
    [reply, respond] = useState(""),
    [busy, wait] = useState(false),
    [error, setError] = useState("");
  const [page = "home", arg] = route,
    set = sets.find((s) => s.id === arg),
    compact = ["set", "edit", "create"].includes(page),
    sidebar = side ?? (!compact && window.innerWidth > 780),
    navRef = useRef(),
    searchRef = useRef();
  useEffect(() => {
    const onHash = () => {
      setRoute(getRoute());
      setMenu("");
      show("");
      setSide(null);
      search("");
      focus(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    document.title =
      (set?.title ||
        [...nav, ...library].find(([p]) => p === page)?.[2] ||
        "Study") + " | Quizmax";
  }, [page, set?.title]);
  useEffect(() => {
    const close = (e) => {
      if (!navRef.current?.contains(e.target)) setMenu("");
      if (!searchRef.current?.contains(e.target)) focus(false);
    };
    const esc = (e) => {
      if (e.key === "Escape") {
        focus(false);
        setMenu("");
        setSide(null);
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
    setMenu("");
    setError("");
    show(name);
    if (name === "School and courses") {
      setSchool(get("profile", "school") || "");
      setCourse(get("profile", "course") || "");
    }
    if (name === "New folder") setFolder("");
  }
  function newFolder() {
    const name = folderName.trim();
    if (!name) return;
    if (folders.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      setError("A folder with that name already exists.");
      return;
    }
    change("folders", name, { name });
    show("");
    go(routeFor("folder", name));
  }
  const filtered = sets.filter((s) =>
    (
      s.title +
      " " +
      s.description +
      " " +
      s.cards.map((c) => c.term + " " + c.definition).join(" ")
    )
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function sidebarButton([p, icon, label]) {
    return (
      <button
        key={p}
        title={label}
        className={"nav-link " + (page === p ? "active" : "")}
        onClick={() => go("/" + p)}
      >
        <Icon name={icon} />
        <span>{label}</span>
        {p === "podcasts" && <small className="beta">Beta</small>}
      </button>
    );
  }
  async function tutor() {
    wait(true);
    setError("");
    try {
      const context = (set ? [set] : sets).flatMap((s) =>
        s.cards.map((c) => c.term + ": " + c.definition),
      );
      const gen = await generate(
        "ask",
        "Question: " + ask + "\nStudy material:\n" + context.join("\n"),
      );
      if (gen?.answer) respond(gen.answer);
      else {
        const tokens =
          ask.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
        const ranked = context
          .map((line) => ({
            line,
            score: tokens.filter((t) => line.toLocaleLowerCase().includes(t))
              .length,
          }))
          .filter((x) => x.score)
          .sort((a, b) => b.score - a.score);
        respond(
          ranked.length
            ? "Related terms from your library\n\n" +
                ranked
                  .slice(0, 4)
                  .map((x) => x.line)
                  .join("\n\n")
            : "No matching terms in your library. Try a term or phrase from a set.",
        );
      }
    } catch (e) {
      setError(e.message);
    } finally {
      wait(false);
    }
  }
  const mainKey = page + "-" + (arg || "");
  if ((page === "learn" || page === "test") && set)
    return <Practice key={mainKey} set={set} mode={page} />;
  function body() {
    if (page === "home") return <Home open={open} sets={sets} />;
    if (page === "create" || (page === "edit" && set))
      return <Editor key={mainKey} setId={arg} />;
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
    if (page === "games") return <GameLibrary sets={sets} />;
    if (["activities", "notifications"].includes(page))
      return <Activity notifications={page === "notifications"} sets={sets} />;
    if (["flashcards", "folders", "folder", "search"].includes(page))
      return <LibraryView key={mainKey} page={page} arg={arg} open={open} />;
    return (
      <main className="library page">
        <h1>Page unavailable</h1>
        <p>This set or page could not be found in your library.</p>
        <Button onClick={() => go("/flashcards")}>Open flashcards</Button>
      </main>
    );
  }
  return (
    <div
      className={
        "shell " +
        (sidebar ? "expanded" : "collapsed") +
        " " +
        (page === "create" || page === "edit" ? "editing" : "")
      }
    >
      {banner && (
        <div className="banner">
          <div className="banner-dots left" />
          <button
            onClick={() => {
              if (sets[0]) go("/daily/" + sets[0].id);
              else go("/create");
            }}
          >
            <strong>DAILY STUDY CHALLENGE</strong>
            <b>5 terms</b>
            <span>Practice now</span>
            <Icon name="right" size={18} />
          </button>
          <div className="banner-dots right" />
          <button
            className="banner-close"
            aria-label="Dismiss announcement"
            onClick={() => {
              setBanner(false);
              change("preferences", "bannerHidden", true);
            }}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      <header className="top">
        <div className="brand-group">
          <Tool
            icon="menu"
            label="Toggle sidebar"
            onClick={() => setSide(!sidebar)}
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
        <div className="searchbox" ref={searchRef}>
          <Icon name="search" />
          <input
            placeholder="Search for practice tests"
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
        <div className="top-actions" ref={navRef}>
          <Button
            className="lecture-btn"
            icon="mic"
            onClick={() => go("/lecture")}
          >
            Record lecture
          </Button>
          <div className="relative">
            <Tool
              icon="plus"
              label="Create study material"
              onClick={() => setMenu(menu === "create" ? "" : "create")}
            />
            {menu === "create" && (
              <div className="popup right">
                {[
                  ["create", "cards", "Flashcard set"],
                  ["guides", "guide", "Study guide"],
                  ["tests", "test", "Practice test"],
                  ["podcasts", "podcast", "Podcast"],
                ].map(([p, i, l]) => (
                  <button onClick={() => go("/" + p)} key={p}>
                    <Icon name={i} />
                    {l}
                  </button>
                ))}
                <button onClick={() => open("New folder")}>
                  <Icon name="folder" />
                  Folder
                </button>
              </div>
            )}
          </div>
          <button
            className="unlimited"
            onClick={() => open("Quizmax Unlimited")}
          >
            Quizmax Unlimited
          </button>
          <button
            className="avatar"
            aria-label="Open profile"
            onClick={() => open("Your profile")}
          >
            Q
          </button>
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
          <p>Your library</p>
          {library.map(sidebarButton)}
          <hr />
          <p>Pinned</p>
          {folders.slice(0, 3).map((f) => (
            <button
              className={"nav-link " + (arg === f.name ? "active" : "")}
              key={f.name}
              title={f.name}
              onClick={() => go(routeFor("folder", f.name))}
            >
              <Icon name="folder" />
              <span>{f.name}</span>
            </button>
          ))}
          <button
            className="nav-link"
            title="New folder"
            onClick={() => open("New folder")}
          >
            <Icon name="plus" />
            <span>New folder</span>
          </button>
        </nav>
      </aside>
      <div className="body-area">
        {page === "daily" && set ? <Daily set={set} /> : body()}
      </div>
      {!["create", "edit", "match", "blocks", "charms", "room"].includes(
        page,
      ) && (
        <button className="ask-button" onClick={() => open("Ask Quizmax")}>
          Ask Quizmax <Icon name="spark" size={17} />
        </button>
      )}
      {modal && (
        <Modal title={modal} close={() => show("")}>
          <div className="stack">
            {modal === "New folder" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  newFolder();
                }}
                className="stack"
              >
                <label className="form-label">
                  Folder name
                  <input
                    value={folderName}
                    autoFocus
                    onChange={(e) => setFolder(e.target.value)}
                    placeholder="e.g. Greek Study"
                  />
                </label>
                <Button kind="primary" disabled={!folderName.trim()}>
                  Create folder
                </Button>
              </form>
            )}
            {modal === "School and courses" && (
              <>
                <label className="form-label">
                  School
                  <input
                    value={school}
                    onChange={(e) => setSchool(e.target.value)}
                  />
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
              </>
            )}
            {modal === "Your profile" && (
              <>
                <div className="row">
                  <span className="avatar">Q</span>
                  <strong>Personal workspace</strong>
                </div>
                <p>Library status · {sync}</p>
                <div className="row wrap">
                  <Button icon="download" onClick={backup}>
                    Export library
                  </Button>
                  <label className="file-link">
                    <Icon name="upload" />
                    Restore backup
                    <input
                      type="file"
                      accept=".json"
                      onChange={async (e) => {
                        if (!e.target.files[0]) return;
                        try {
                          await restore(e.target.files[0]);
                        } catch (x) {
                          setError(x.message);
                        }
                      }}
                    />
                  </label>
                </div>
                <Button
                  icon="school"
                  onClick={() => open("School and courses")}
                >
                  Edit school and courses
                </Button>
                <Button icon="cards" onClick={() => go("/flashcards")}>
                  My flashcards
                </Button>
              </>
            )}
            {modal === "Quizmax Unlimited" && (
              <>
                <p>
                  Your personal workspace includes unlimited flashcard sets,
                  Learn sessions, practice tests, note tools, and games.
                </p>
                <Button kind="primary" onClick={() => go("/create")}>
                  Create a flashcard set
                </Button>
              </>
            )}
            {modal === "Ask Quizmax" && (
              <>
                <label className="form-label">
                  Ask about your study material
                  <textarea
                    value={ask}
                    onChange={(e) => setAsk(e.target.value)}
                    placeholder="What does τούτου mean?"
                  />
                </label>
                <Button
                  kind="primary"
                  disabled={!ask.trim() || busy}
                  onClick={tutor}
                >
                  {busy ? "Searching…" : "Ask question"}
                </Button>
                {reply && <p className="pre">{reply}</p>}
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
function Home({ open, sets }) {
  const { get, change } = useStudy(),
    [menu, setMenu] = useState(""),
    course = get("profile", "course"),
    school = get("profile", "school");
  const tiles = [
    [
      "friends",
      "Study with friends",
      "groups",
      "You can now study with friends!",
      "Invite your friends to any activity and share your progress and results with each other!",
      "Start studying with friends",
      () => go("/groups"),
      LeaderArt,
    ],
    [
      "courses",
      "Personalize your content",
      "school",
      course || "Find the latest content based on your courses",
      school || "",
      "Update school and courses",
      () => open("School and courses"),
      null,
    ],
    [
      "podcast",
      "New: Podcast mode",
      "podcast",
      "Make a podcast from your notes",
      "",
      "Generate a podcast",
      () => go("/podcasts"),
      PlayerArt,
    ],
  ];
  return (
    <main className="home page">
      {tiles
        .filter(([key]) => !get("dismissed", key))
        .map(([key, kicker, icon, title, desc, action, fn, Art]) => (
          <section className="home-section" key={key}>
            <p className="eyebrow">{kicker}</p>
            <div className={"promo " + (Art ? "with-art" : "single")}>
              <div className="promo-text">
                <div className="row between">
                  <span className={"feature-icon " + key}>
                    {key === "courses" ? (
                      <Logo />
                    ) : (
                      <Icon name={icon} size={38} strokeWidth={2.6} />
                    )}
                  </span>
                  <div className="relative">
                    <button
                      className="dots"
                      aria-label={kicker + " options"}
                      onClick={() => setMenu(menu === key ? "" : key)}
                    >
                      ⋮
                    </button>
                    {menu === key && (
                      <div className="popup right">
                        <button
                          onClick={() => {
                            change("dismissed", key, true);
                            setMenu("");
                          }}
                        >
                          Hide suggestion
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <h3>{title}</h3>
                {desc && <p>{desc}</p>}
                <Button kind={Art ? "primary" : "tint"} onClick={fn}>
                  {action}
                </Button>
              </div>
              {Art && <Art />}
            </div>
          </section>
        ))}
      <section className="home-section">
        <h3>{course ? "Study sets for your courses" : "From your library"}</h3>
        <div className="shelf">
          {[...sets]
            .sort(
              (a, b) =>
                Number(
                  course &&
                    course
                      .split(",")
                      .some((c) =>
                        b.title.toLowerCase().includes(c.trim().toLowerCase()),
                      ),
                ) -
                Number(
                  course &&
                    course
                      .split(",")
                      .some((c) =>
                        a.title.toLowerCase().includes(c.trim().toLowerCase()),
                      ),
                ),
            )
            .slice(0, 3)
            .map((s) => (
              <button key={s.id} onClick={() => go("/set/" + s.id)}>
                <span className="set-icon">
                  <Icon name="cards" />
                </span>
                <h3>{s.title}</h3>
                <small>{s.cards.length} terms</small>
              </button>
            ))}
        </div>
      </section>
      {tiles.some(([k]) => get("dismissed", k)) && (
        <Button
          onClick={() => tiles.forEach(([k]) => change("dismissed", k, null))}
        >
          Restore home suggestions
        </Button>
      )}
    </main>
  );
}
function LibraryView({ page, arg, open }) {
  const { list, get, change, notify } = useStudy(),
    sets = list("sets"),
    [filter, setFilter] = useState(""),
    [only, bookmarked] = useState(false),
    [manage, show] = useState(false);
  const file = useRef();
  const isFolder = page === "folder",
    query = page === "search" ? arg : filter;
  const filtered = sets.filter(
    (s) =>
      (!isFolder || s.folder === arg) &&
      (!only || get("bookmarks", s.id)) &&
      (
        s.title +
        " " +
        s.description +
        " " +
        s.cards.map((c) => c.term + " " + c.definition).join(" ")
      )
        .toLowerCase()
        .includes((query || "").toLowerCase()),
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
  return (
    <main className="library page">
      <p className="eyebrow">Your library</p>
      <div className="row between wrap">
        <h1>
          {isFolder
            ? arg
            : page === "folders"
              ? "Folders"
              : page === "search"
                ? "Search results"
                : "Flashcards"}
        </h1>
        <Button
          kind="primary"
          icon="plus"
          onClick={() =>
            page === "folders"
              ? open("New folder")
              : isFolder
                ? show(true)
                : go("/create")
          }
        >
          {page === "folders"
            ? "New folder"
            : isFolder
              ? "Manage sets"
              : "Create set"}
        </Button>
      </div>
      {page === "folders" ? (
        list("folders").map((f) => (
          <button
            className="set-item"
            key={f.name}
            onClick={() => go(routeFor("folder", f.name))}
          >
            <span className="set-icon">
              <Icon name="folder" />
            </span>
            <span>
              <strong>{f.name}</strong>
              <small>
                {sets.filter((s) => s.folder === f.name).length} sets
              </small>
            </span>
            <Icon name="right" />
          </button>
        ))
      ) : (
        <>
          <div className="row wrap list-bar">
            {page === "search" ? (
              <b>Results for “{arg}”</b>
            ) : (
              <input
                placeholder="Find a set"
                aria-label="Find a set"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            )}
            <Button
              icon="bookmark"
              kind={only ? "tint" : ""}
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
          <SetList sets={filtered} onOpen={(s) => go("/set/" + s.id)} />
        </>
      )}
      {manage && (
        <Modal title={"Sets in " + arg} close={() => show(false)}>
          {sets.map((s) => (
            <label key={s.id} className="check-label">
              <input
                type="checkbox"
                checked={s.folder === arg}
                onChange={(e) =>
                  change("sets", s.id, {
                    ...s,
                    folder: e.target.checked ? arg : "",
                  })
                }
              />
              {s.title}
            </label>
          ))}
          <Button kind="primary" onClick={() => show(false)}>
            Done
          </Button>
        </Modal>
      )}
    </main>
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
      <h1>{notifications ? "Notifications" : "Activities"}</h1>
      {notifications ? (
        due.length ? (
          sets
            .filter((s) => due.some((p) => p.setId === s.id))
            .map((s) => (
              <button
                className="set-item"
                key={s.id}
                onClick={() => go("/set/" + s.id)}
              >
                <Icon name="clock" />
                Cards due for review · {s.title}
              </button>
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
function Daily({ set }) {
  const { change } = useStudy();
  return (
    <main className="library page">
      <p className="eyebrow">Daily study challenge</p>
      <h1>Review five terms</h1>
      <p>{set.title}</p>
      <Button
        kind="primary"
        onClick={() => {
          change("settings", set.id + ":learn", {
            type: "Multiple choice",
            goal: "Quick review",
            shuffle: true,
          });
          go("/learn/" + set.id);
        }}
      >
        Start practice
      </Button>
    </main>
  );
}
