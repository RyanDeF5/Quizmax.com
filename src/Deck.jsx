import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Button, Icon, Tool, Modal } from "./ui.jsx";
import { download, go, id, shuffle, speak } from "./core.js";
export function GameTiles({ onChoose }) {
  return (
    <div className="game-tiles">
      {["Match", "Blocks", "Charms"].map((g, i) => (
        <button
          className={"game-tile game" + i}
          key={g}
          onClick={() => onChoose(g.toLowerCase())}
        >
          <strong>{g}</strong>
          <div className="game-graphic" aria-hidden="true">
            {Array.from({ length: 12 }, (_, j) => (
              <i key={j} />
            ))}
          </div>
        </button>
      ))}
    </div>
  );
}
export default function Deck({ set }) {
  const { get, list, change, recordAnswer, log, notify } = useStudy(),
    [idx, index] = useState(0),
    [flip, flipped] = useState(false),
    [hint, hinted] = useState(false),
    [modal, show] = useState(""),
    [auto, play] = useState(false),
    [full, expand] = useState(false),
    [order, reorder] = useState(set.cards.map((c) => c.id)),
    [filter, setFilter] = useState("All terms"),
    [pin, setPin] = useState(null),
    [rating, rate] = useState(get("ratings", set.id) || 0);
  const [opts, options] = useState(() => ({
    first: "term",
    sort: "Browse",
    stars: false,
    daily: 20,
    ...get("settings", "deck:" + set.id),
  }));
  const day = new Date().toLocaleDateString("en-CA"),
    due = set.cards.filter(
      (c) => (get("progress", set.id + ":" + c.id)?.due || 0) <= Date.now(),
    ),
    seenToday = set.cards.filter(
      (c) => get("progress", set.id + ":" + c.id)?.firstDay === day,
    ).length;
  const dueIds = new Set(
    [
      ...due.filter((c) => get("progress", set.id + ":" + c.id)?.due),
      ...due
        .filter((c) => !get("progress", set.id + ":" + c.id)?.due)
        .slice(0, Math.max(0, opts.daily - seenToday)),
    ].map((c) => c.id),
  );
  const deck = order
    .map((key) => set.cards.find((c) => c.id === key))
    .filter(
      (c) =>
        c &&
        (!opts.stars || get("stars", set.id + ":" + c.id)) &&
        (opts.sort !== "Spaced repetition" || dueIds.has(c.id)),
    );
  const at = Math.min(idx, Math.max(0, deck.length - 1)),
    card = deck[at],
    side = flip ? (opts.first === "term" ? "definition" : "term") : opts.first;
  const starred = (c) => !!get("stars", set.id + ":" + c.id);
  function toggle(c) {
    change("stars", set.id + ":" + c.id, starred(c) ? null : true);
  }
  function move(n) {
    if (!deck.length) return;
    index((at + n + deck.length) % deck.length);
    flipped(false);
    hinted(false);
  }
  function chooseOpt(k, v) {
    const o = { ...opts, [k]: v };
    options(o);
    change("settings", "deck:" + set.id, o);
    index(0);
    flipped(false);
    hinted(false);
  }
  function sort(level) {
    if (!card) return;
    const prior = get("progress", set.id + ":" + card.id),
      days = {
        Repeat: 0.007,
        Hard: 1,
        Okay: Math.max(2, (prior?.interval || 1) * 2),
        Easy: Math.max(4, (prior?.interval || 1) * 3),
      }[level];
    recordAnswer(
      set.id,
      card.id,
      !["Repeat", "Still learning"].includes(level),
      days
        ? {
            due: Date.now() + days * 86400000,
            interval: days,
            firstDay: prior?.firstDay || day,
          }
        : {},
    );
    if (opts.sort === "Spaced repetition") {
      flipped(false);
      hinted(false);
    } else move(1);
  }
  useEffect(() => {
    if (!auto || !card) return;
    const t = setTimeout(() => (flip ? move(1) : flipped(true)), 2500);
    return () => clearTimeout(t);
  }, [auto, at, flip, card?.id]);
  useEffect(() => {
    function key(e) {
      if (
        modal ||
        e.target.closest("input,textarea,select,dialog") ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey
      )
        return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        move(1);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        move(-1);
      }
      if (
        e.code === "Space" &&
        (!e.target.closest("button") ||
          e.target.classList.contains("flashface"))
      ) {
        e.preventDefault();
        flipped((v) => !v);
      }
      if (e.key === "Escape") expand(false);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function read() {
    if (card.audio && side === "term")
      new Audio(card.audio)
        .play()
        .catch(() => notify("Audio playback failed."));
    else if (!speak(card[side]))
      notify("Speech is unavailable in this browser.");
  }
  function calendar() {
    const stamp = (d) =>
        d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z",
      start = new Date(Date.now() + 86400000);
    download(
      "quizmax-study.ics",
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Quizmax//Study//EN",
        "BEGIN:VEVENT",
        "UID:" + id() + "@quizmax",
        "DTSTAMP:" + stamp(new Date()),
        "DTSTART:" + stamp(start),
        "DURATION:PT20M",
        "SUMMARY:Study " +
          set.title.replace(/[\r\n]/g, " ").replace(/([,;\\])/g, "\\$1"),
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
      "text/calendar",
    );
  }
  const progress = (c) => {
    const p = get("progress", set.id + ":" + c.id);
    return !p ? "Not studied" : p.streak >= 2 ? "Mastered" : "Still learning";
  };
  return (
    <main className="deck page">
      <div className="row between wrap deck-title">
        <h1>{set.title}</h1>
        <div className="row wrap">
          <Button
            kind="tint"
            icon="podcast"
            onClick={() => go("/podcasts/" + set.id)}
          >
            Listen as a podcast
          </Button>
          <Tool
            icon="bookmark"
            label={
              get("bookmarks", set.id) ? "Remove bookmark" : "Bookmark set"
            }
            aria-pressed={!!get("bookmarks", set.id)}
            onClick={() =>
              change(
                "bookmarks",
                set.id,
                get("bookmarks", set.id) ? null : true,
              )
            }
          />
          <Tool icon="calendar" label="Add to calendar" onClick={calendar} />
          <Tool
            icon="share"
            label="Share or export set"
            onClick={() => show("Share set")}
          />
          <Tool
            icon="more"
            label="Set actions"
            onClick={() => show("Set options")}
          />
        </div>
      </div>
      <button className="rating" onClick={() => show("Rate this set")}>
        <Icon name="star" fill="#ffcd1f" color="#ffcd1f" />
        {rating ? rating + " / 5 · Your rating" : "Leave the first rating"}
      </button>
      <div className="dual">
        <Button
          kind="tint"
          icon="groups"
          onClick={() => go("/groups/" + set.id)}
        >
          Study with friends
        </Button>
        <Button kind="tint" icon="live" onClick={() => go("/groups/" + set.id)}>
          Play live games
        </Button>
      </div>
      <div className="modes">
        {[
          ["cards", "Flashcards"],
          ["target", "Learn"],
          ["test", "Test"],
        ].map(([icon, label], i) => (
          <Button
            key={label}
            icon={icon}
            onClick={() =>
              i === 0
                ? expand(true)
                : go("/" + label.toLowerCase() + "/" + set.id)
            }
          >
            {label}
          </Button>
        ))}
      </div>
      <div className={"flash-zone " + (full ? "fullscreen" : "")}>
        <section className="flash-card">
          {card ? (
            <>
              <div className="row between card-tools">
                <Button kind="text" icon="hint" onClick={() => hinted(!hint)}>
                  {hint ? "Hide hint" : "Get a hint"}
                </Button>
                <div className="row">
                  <Tool icon="volume" label="Play audio" onClick={read} />
                  <Tool
                    icon="star"
                    label={starred(card) ? "Unstar card" : "Star card"}
                    aria-pressed={starred(card)}
                    onClick={() => toggle(card)}
                  />
                </div>
              </div>
              <button
                className="flashface"
                onClick={() => flipped(!flip)}
                aria-label={"Flip card: " + card[side]}
              >
                {card[side + "Image"] && (
                  <img src={card[side + "Image"]} alt={side + " image"} />
                )}
                <span style={card[side + "Style"]}>{card[side]}</span>
                {hint && (
                  <small>
                    Hint ·{" "}
                    {card[side === "term" ? "definition" : "term"].slice(0, 3)}…
                  </small>
                )}
              </button>
            </>
          ) : (
            <div className="empty-card">
              <h2>
                {opts.sort === "Spaced repetition"
                  ? "You’re caught up"
                  : "No starred cards"}
              </h2>
              <Button onClick={() => show("Flashcard settings")}>
                Change settings
              </Button>
            </div>
          )}
        </section>
        <div className="deck-controls">
          <Button kind="tint" onClick={() => show("Sort flashcards")}>
            Sort flashcards
          </Button>
          <div className="row">
            <Tool icon="prev" label="Previous card" onClick={() => move(-1)} />
            <b>
              {card ? at + 1 : 0} / {deck.length}
            </b>
            <Tool icon="next" label="Next card" onClick={() => move(1)} />
          </div>
          <div className="row">
            <Tool
              icon={auto ? "pause" : "play"}
              label="Toggle autoplay"
              onClick={() => play(!auto)}
            />
            <Tool
              icon="shuffle"
              label="Shuffle flashcards"
              onClick={() => {
                reorder(shuffle(order));
                index(0);
                flipped(false);
                hinted(false);
              }}
            />
            <Tool
              icon="settings"
              label="Flashcard settings"
              onClick={() => show("Flashcard settings")}
            />
            <Tool
              icon={full ? "close" : "full"}
              label={full ? "Exit full screen" : "Full screen"}
              onClick={() => expand(!full)}
            />
          </div>
        </div>
        <div className="progress-line">
          <i
            style={{
              width: deck.length ? ((at + 1) / deck.length) * 100 + "%" : "0%",
            }}
          />
        </div>
        {opts.sort !== "Browse" && card && (
          <div className="row center wrap">
            {(opts.sort === "Basic sorting"
              ? ["Still learning", "Know it"]
              : ["Repeat", "Hard", "Okay", "Easy"]
            ).map((l) => (
              <Button key={l} onClick={() => sort(l)}>
                {l}
              </Button>
            ))}
          </div>
        )}
      </div>
      <h3>Play your way to mastery with fun games</h3>
      <GameTiles onChoose={(g) => go("/" + g + "/" + set.id)} />
      {set.diagram && (
        <section>
          <h2>Study diagram</h2>
          <div className="diagram">
            <img src={set.diagram.image} alt="Labeled study diagram" />
            {set.diagram.points
              .filter((p) => set.cards.some((c) => c.id === p.id))
              .map((p, i) => (
                <button
                  key={p.id}
                  style={{ left: p.x * 100 + "%", top: p.y * 100 + "%" }}
                  onClick={() => setPin(pin === p.id ? null : p.id)}
                >
                  {i + 1}
                </button>
              ))}
          </div>
          {pin && (
            <p>
              {set.cards.find((c) => c.id === pin)?.term} ·{" "}
              {set.cards.find((c) => c.id === pin)?.definition}
            </p>
          )}
        </section>
      )}
      <div className="row between wrap">
        <h2>Terms in this set ({set.cards.length})</h2>
        <select
          aria-label="Filter by progress"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {[
            "All terms",
            "Starred",
            "Not studied",
            "Still learning",
            "Mastered",
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      {set.description && <p>{set.description}</p>}
      {set.cards
        .filter(
          (c) =>
            filter === "All terms" ||
            (filter === "Starred" ? starred(c) : progress(c) === filter),
        )
        .map((c) => (
          <div className="term-row" key={c.id}>
            <strong style={c.termStyle}>{c.term}</strong>
            <span style={c.definitionStyle}>{c.definition}</span>
            <Tool
              icon="star"
              label={"Star " + c.term}
              aria-pressed={starred(c)}
              onClick={() => toggle(c)}
            />
          </div>
        ))}
      {modal && (
        <Modal title={modal} close={() => show("")}>
          <div className="stack">
            {modal === "Set options" && (
              <>
                <Button icon="edit" onClick={() => go("/edit/" + set.id)}>
                  Edit set
                </Button>
                <Button
                  icon="copy"
                  onClick={() => {
                    const s = {
                      ...set,
                      id: id(),
                      title: set.title + " (copy)",
                    };
                    change("sets", s.id, s);
                    go("/set/" + s.id);
                  }}
                >
                  Make a copy
                </Button>
                <label className="form-label">
                  Folder
                  <select
                    value={set.folder || ""}
                    onChange={(e) =>
                      change("sets", set.id, { ...set, folder: e.target.value })
                    }
                  >
                    <option value="">No folder</option>
                    {list("folders").map((f) => (
                      <option key={f.name}>{f.name}</option>
                    ))}
                  </select>
                </label>
                <Button icon="trash" onClick={() => show("Delete this set?")}>
                  Delete set
                </Button>
              </>
            )}
            {modal === "Delete this set?" && (
              <>
                <p>Remove {set.title} from your library?</p>
                <Button
                  kind="danger"
                  onClick={() => {
                    change("sets", set.id, null);
                    go("/flashcards");
                  }}
                >
                  Delete set
                </Button>
              </>
            )}
            {modal === "Share set" && (
              <>
                <p>
                  Export a copy to study on another device or share with a
                  friend.
                </p>
                <Button
                  icon="download"
                  onClick={() =>
                    download("quizmax-set.json", JSON.stringify(set, null, 2))
                  }
                >
                  Download flashcard set
                </Button>
                <Button
                  icon="copy"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        set.cards
                          .map((c) => c.term + "\t" + c.definition)
                          .join("\n"),
                      );
                      notify("Terms copied.");
                    } catch {
                      notify("Clipboard is unavailable. Use Download instead.");
                    }
                  }}
                >
                  Copy terms and definitions
                </Button>
              </>
            )}
            {modal === "Rate this set" && (
              <div className="row">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    className="rating"
                    aria-label={n + " stars"}
                    onClick={() => {
                      rate(n);
                      change("ratings", set.id, n);
                      show("");
                    }}
                  >
                    <Icon name="star" fill={n <= rating ? "#ffcd1f" : "none"} />
                  </button>
                ))}
              </div>
            )}
            {(modal === "Flashcard settings" ||
              modal === "Sort flashcards") && (
              <>
                <label className="form-label">
                  Study mode
                  <select
                    value={opts.sort}
                    onChange={(e) => chooseOpt("sort", e.target.value)}
                  >
                    {["Browse", "Basic sorting", "Spaced repetition"].map(
                      (s) => (
                        <option key={s}>{s}</option>
                      ),
                    )}
                  </select>
                </label>
                <label className="form-label">
                  Show first
                  <select
                    value={opts.first}
                    onChange={(e) => chooseOpt("first", e.target.value)}
                  >
                    <option value="term">Term</option>
                    <option value="definition">Definition</option>
                  </select>
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={opts.stars}
                    onChange={(e) => chooseOpt("stars", e.target.checked)}
                  />
                  Study starred cards only
                </label>
                {opts.sort === "Spaced repetition" && (
                  <label className="form-label">
                    New cards per day
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={opts.daily}
                      onChange={(e) =>
                        chooseOpt("daily", Math.max(1, Number(e.target.value)))
                      }
                    />
                  </label>
                )}
                <Button kind="primary" onClick={() => show("")}>
                  Done
                </Button>
              </>
            )}
          </div>
        </Modal>
      )}
    </main>
  );
}
