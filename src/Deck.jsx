import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Button, CardNote, Icon, Menu, Modal, Tool } from "./ui.jsx";
import { download, go, id, shuffle, sideLanguage, speak } from "./core.js";
import { useLibraryActions } from "./actions.jsx";
import { ImportDialog, transferMenu } from "./transfer.jsx";
import { Context, SentenceMenu, SentenceSkeleton, useSentences } from "./sentences.jsx";
import { plain } from "./ai.js";
import { pref } from "./prefs.js";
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
    actions = useLibraryActions(),
    [idx, index] = useState(0),
    [flip, flipped] = useState(false),
    [hint, hinted] = useState(false),
    [modal, show] = useState(""),
    [auto, play] = useState(false),
    [full, expand] = useState(false),
    [order, reorder] = useState(set.cards.map((c) => c.id)),
    [filter, setFilter] = useState("All terms"),
    [pin, setPin] = useState(null),
    [dir, setDir] = useState(1),
    [importing, setImporting] = useState(false),
    sentences = useSentences(set),
    [rating, rate] = useState(get("ratings", set.id) || 0);
  const [opts, options] = useState(() => ({
    first: pref("flashFirst"),
    sort: "Browse",
    stars: false,
    daily: Number(pref("dailyNew")) || 20,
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
    card = deck[at];
  const starred = (c) => !!get("stars", set.id + ":" + c.id);
  function toggle(c) {
    change("stars", set.id + ":" + c.id, starred(c) ? null : true);
  }
  function move(n) {
    if (!deck.length) return;
    setDir(n < 0 ? -1 : 1);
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
        !e.target.closest("button, [role=menu]")
      ) {
        e.preventDefault();
        flipped((v) => !v);
      }
      if (e.key === "Escape") expand(false);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function say(c, which) {
    if (c.audio && which === "term")
      new Audio(c.audio).play().catch(() => notify("Audio playback failed."));
    else if (!speak(c[which], { lang: sideLanguage(set, which, c[which]) }))
      notify("Speech is unavailable in this browser.");
  }
  // Read an example sentence (term language) or its translation.
  function sayContext(c, which) {
    const s = sentences.of(c);
    if (!s) return;
    const text = plain(which === "term" ? s.sentence : s.translation);
    speak(text, { lang: sideLanguage(set, which, text) });
  }
  const other = opts.first === "term" ? "definition" : "term";
  // Write sentences for the cards just ahead first.
  useEffect(() => {
    sentences.prioritize(deck.slice(at, at + 6).map((c) => c.id));
  }, [at, card?.id]);
  // Settings → Audio: read each card aloud as it appears or flips.
  useEffect(() => {
    if (!card || !pref("autoplayAudio")) return;
    const t = setTimeout(() => say(card, flip ? other : opts.first), 250);
    return () => clearTimeout(t);
  }, [card?.id, flip]);
  function resetProgress() {
    set.cards.forEach((c) => {
      const key = set.id + ":" + c.id;
      if (get("progress", key)) change("progress", key, null);
    });
    change("sessions", set.id + ":learn", null);
    notify("Progress reset for this set.");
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
          <Menu
            label="Import or export"
            trigger={
              <button className="btn transfer-trigger">
                <Icon name="download" size={18} />
                <span>Import / Export</span>
                <Icon name="down" size={15} />
              </button>
            }
            items={[
              ...transferMenu(set, { notify, openImport: () => setImporting(true) }),
              "divider",
              { label: "Print", icon: "print", onClick: () => print() },
            ]}
          />
          <Menu
            label="Set actions"
            items={[
              { label: "Edit", icon: "edit", onClick: () => go("/edit/" + set.id) },
              { label: set.folder ? "Move to another folder" : "Add to folder", icon: "move", onClick: () => actions.open("move", set) },
              { label: "Make a copy", icon: "copy", onClick: () => actions.copySet(set) },
              { label: "Add to calendar", icon: "calendar", onClick: calendar },
              { label: "Flashcard settings", icon: "settings", onClick: () => show("Flashcard settings") },
              { label: "Reset progress", icon: "reset", onClick: () => show("Reset progress?") },
              "divider",
              { label: "Delete set", icon: "trash", danger: true, onClick: () => actions.open("deleteSet", set) },
            ]}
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
      <div className="row between wrap deck-toolbar">
        <SentenceMenu sentences={sentences} align="start" />
      </div>
      <div className={"flash-zone " + (full ? "fullscreen" : "")}>
        <section className="flash-card">
          {card ? (
            // Two faces on one card that turns over (rotateX, like Quizlet).
            // A fresh element per card, so moving on never shows the answer
            // mid-turn.
            <div
              key={card.id}
              data-dir={dir}
              className={"flip-card" + (flip ? " flipped" : "")}
              role="button"
              tabIndex={0}
              aria-label={(flip ? "Showing " + other : "Showing " + opts.first) + ". Flip card"}
              onClick={(e) => {
                if (!e.target.closest(".card-tools")) flipped(!flip);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.target === e.currentTarget) {
                  e.preventDefault();
                  flipped(!flip);
                }
              }}
            >
              <div className="flip-inner">
                {[opts.first, other].map((face, i) => {
                  const ctx = sentences.of(card);
                  return (
                    <div
                      key={face}
                      className={"flip-face " + (i ? "back" : "front")}
                      aria-hidden={flip ? i === 0 : i === 1}
                    >
                      <div className="row between card-tools">
                        {i === 0 ? (
                          <Button kind="text" icon="hint" tabIndex={flip ? -1 : 0} onClick={() => hinted(!hint)}>
                            {hint ? "Hide hint" : "Get a hint"}
                          </Button>
                        ) : (
                          <span className="face-label">{face === "term" ? "Term" : "Definition"}</span>
                        )}
                        <div className="row">
                          <Tool
                            icon="volume"
                            label={"Play " + face}
                            tabIndex={flip === !!i ? 0 : -1}
                            onClick={() => say(card, face)}
                          />
                          <Tool
                            icon="star"
                            label={starred(card) ? "Unstar card" : "Star card"}
                            aria-pressed={starred(card)}
                            tabIndex={flip === !!i ? 0 : -1}
                            onClick={() => toggle(card)}
                          />
                        </div>
                      </div>
                      <div className="face-body">
                        {card[face + "Image"] && (
                          <img src={card[face + "Image"]} alt={face + " image"} />
                        )}
                        <span className="face-text" style={card[face + "Style"]}>
                          {card[face]}
                        </span>
                        {ctx ? (
                          <Context
                            className="face-ctx"
                            text={face === "term" ? ctx.sentence : ctx.translation}
                          />
                        ) : (
                          face === "term" &&
                          sentences.pending(card) && <SentenceSkeleton className="face-ctx" />
                        )}
                        {i === 1 && card.notes && <CardNote className="face-note" text={card.notes} />}
                        {hint && i === 0 && (
                          <small className="face-hint">
                            Hint · {card[other].slice(0, 3)}…
                          </small>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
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
            <div className="term-side">
              <strong style={c.termStyle}>{c.term}</strong>
              {sentences.of(c) && (
                <button className="ctx-play" title="Play example sentence" onClick={() => sayContext(c, "term")}>
                  <Context text={sentences.of(c).sentence} />
                </button>
              )}
            </div>
            <div className="def-side">
              <span style={c.definitionStyle}>{c.definition}</span>
              {sentences.of(c) && <Context text={sentences.of(c).translation} />}
              {c.notes && <CardNote className="row-note" text={c.notes} />}
            </div>
            <span className="row term-tools">
            <Tool
              icon="volume"
              label={"Play " + c.term}
              onClick={() => say(c, "term")}
            />
            <Tool
              icon="star"
              label={"Star " + c.term}
              aria-pressed={starred(c)}
              onClick={() => toggle(c)}
            />
            </span>
          </div>
        ))}
      {modal && (
        <Modal title={modal} close={() => show("")}>
          <div className="stack">
            {modal === "Reset progress?" && (
              <>
                <p className="muted">
                  This clears Learn mastery, flashcard sorting and spaced
                  repetition for every card in {set.title}.
                </p>
                <div className="row end">
                  <Button onClick={() => show("")}>Cancel</Button>
                  <Button
                    kind="danger-solid"
                    onClick={() => {
                      resetProgress();
                      show("");
                    }}
                  >
                    Reset progress
                  </Button>
                </div>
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
      {actions.dialogs}
      {importing && <ImportDialog set={set} close={() => setImporting(false)} />}
    </main>
  );
}
