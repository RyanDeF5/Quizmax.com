import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Button, Confirm, Icon, Modal, Popover, Switch, Tool } from "./ui.jsx";
import {
  answerParts,
  emptyCard,
  go,
  guardLeave,
  id,
  parsePairs,
  fileData,
  readFileText,
  languages,
} from "./core.js";
import { generate, Recorder } from "./material.jsx";
import { aiStatus } from "./ai.js";
import { pref } from "./prefs.js";
import { AiCreate } from "./aiCreate.jsx";
import { SentenceMenu } from "./sentences.jsx";
const langLabel = (code) => languages.find(([c]) => c === code)?.[1];
const cardHasWork = (c) =>
  !!(c.term.trim() || c.definition.trim() || c.termImage || c.definitionImage || c.notes?.trim());
// Anything the user would be sorry to lose on the Create page.
const hasWork = (d) => !!(d.title.trim() || d.description?.trim() || d.diagram || d.cards.some(cardHasWork));
function ImageField({ value, onChange, label }) {
  return (
    <label className="image-field" title={label}>
      {value ? (
        <img src={value} alt={label} />
      ) : (
        <>
          <Icon name="image" />
          <small>Image</small>
        </>
      )}
      <input
        type="file"
        aria-label={label}
        accept="image/*"
        onChange={async (e) => {
          const f = e.target.files[0];
          if (f) onChange(await fileData(f));
        }}
      />
    </label>
  );
}
// How typed answers are checked in Learn and Test. A menu, like Example
// sentences, so the option can explain itself.
function AnswerMenu({ on, onChange }) {
  return (
    <Popover
      label="Answer checking"
      className="ai-panel opt-panel"
      align="start"
      trigger={
        <button className={"ai-trigger opt-trigger" + (on ? " on" : "")}>
          <span className="opt-badge">
            <Icon name="test" size={14} />
          </span>
          <span className="ai-trigger-label">Comma answers</span>
          <Icon name="down" size={15} className="ai-caret" />
        </button>
      }
    >
      <header className="ai-panel-head">
        <span className="opt-badge lg">
          <Icon name="test" size={18} />
        </span>
        <div>
          <strong>Answer checking</strong>
          <p>How typed answers are checked in Learn and Test.</p>
        </div>
      </header>
      <div className="ai-options">
        <div className="ai-opt">
          <span>
            <strong>Comma-separated answers</strong>
            <small>
              Each part counts as a correct answer on its own, so “big, large” accepts “big” or “large”.
            </small>
          </span>
          <Switch label="Comma-separated answers" checked={on} onChange={onChange} />
        </div>
      </div>
    </Popover>
  );
}
// AI definition suggestions stack: each one picked is added to the
// definition and picking it again takes it out. Short ones join with commas
// ("love, charity"); longer ones, or ones with commas of their own, join with
// semicolons so they stay whole.
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pickRe = (d) => new RegExp("(^|[,;]\\s*)" + escapeRe(d) + "(?=\\s*[,;]|\\s*$)");
const hasPick = (def, d) => pickRe(d).test(def.trim());
const longPick = (d) => d.includes(",") || d.split(/\s+/).length > 4;
function togglePick(def, d) {
  const text = def.trim();
  if (hasPick(text, d))
    return text
      .replace(pickRe(d), "$1")
      .replace(/([,;])\s*[,;]\s*/g, "$1 ")
      .replace(/^\s*[,;]\s*|\s*[,;]\s*$/g, "")
      .trim();
  if (!text) return d;
  const longText = text.includes(";") || text.split(/,\s*/).some((p) => p.split(/\s+/).length > 4);
  const sep = longPick(d) || longText ? "; " : ", ";
  return text.replace(/[,;]\s*$/, "") + sep + d;
}
// A text box that grows with its text, so long definitions are never cut off.
function GrowField(props) {
  const ref = useRef();
  useLayoutEffect(() => {
    const el = ref.current;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [props.value]);
  return <textarea ref={ref} rows="1" className="grow-field" {...props} />;
}
export default function Editor({ setId, aiFocus = false }) {
  const { get, list, change, notify } = useStudy(),
    original = get("sets", setId),
    draftKey = setId || "new";
  const [draft, setDraft] = useState(
    () =>
      get("drafts", draftKey) ||
      original || {
        id: id(),
        title: "",
        description: "",
        folder: "",
        commaAnswers: !!pref("commaAnswers"),
        cards: [emptyCard(), emptyCard()],
      },
  );
  const [modal, setModal] = useState(""),
    [text, setText] = useState(""),
    [delim, setDelim] = useState("auto"),
    [selected, select] = useState(""),
    [suggestions, setSuggestions] = useState(() => pref("suggestions")),
    [find, setFind] = useState(""),
    [replacement, setReplacement] = useState(""),
    [error, setError] = useState(""),
    [ai, setAi] = useState({ chat: false }),
    [suggest, setSuggest] = useState(null),
    [aiOpen, setAiOpen] = useState(!original || aiFocus),
    [leaving, setLeaving] = useState(null),
    [clearing, setClearing] = useState(false),
    [flash, setFlash] = useState(null),
    suggestCache = useRef(new Map());
  useEffect(() => {
    aiStatus().then(setAi);
  }, []);
  // AI definition suggestions for a card whose term is filled in.
  async function suggestFor(card) {
    const term = card.term.trim();
    if (!suggestions || !ai.chat || !term || card.definition.trim()) return;
    const key = term.toLowerCase();
    if (suggestCache.current.has(key))
      return setSuggest({ cardId: card.id, term, items: suggestCache.current.get(key) });
    setSuggest({ cardId: card.id, term, busy: true, items: [] });
    try {
      const examples = live.current.cards
        .filter((c) => c.id !== card.id && c.term.trim() && c.definition.trim())
        .slice(0, 8)
        .map((c) => ({ term: c.term, definition: c.definition }));
      const r = await generate(
        "define",
        JSON.stringify({
          term,
          setTitle: live.current.title,
          termLanguage: langLabel(live.current.termLang) || "detect from the term",
          // With no other cards to copy, the model would guess the language
          // (often echoing the term back), so it falls back to English.
          definitionLanguage:
            langLabel(live.current.definitionLang) ||
            (examples.length ? "the language of the examples" : "English"),
          examples,
        }),
      );
      // A flashcard definition doesn't need a closing full stop, and the term
      // copied back (ἁμαρτία for "ἁμαρτία, ας, ἡ") isn't a suggestion.
      const bare = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
      const echoes = new Set([bare(term), bare(term.split(",")[0])]);
      const items = [
        ...new Set(
          (Array.isArray(r) ? r : r?.definitions || [])
            .map((d) => String(d).trim().replace(/(?<!\.)\.$/, ""))
            .filter((d) => d && !echoes.has(bare(d))),
        ),
      ].slice(0, 3);
      suggestCache.current.set(key, items);
      setSuggest((s) => (s?.cardId === card.id ? { cardId: card.id, term, items } : s));
    } catch {
      setSuggest((s) => (s?.cardId === card.id ? null : s));
    }
  }
  const live = useRef(draft),
    changed = useRef(false),
    saved = useRef(false),
    start = useRef(null);
  live.current = draft;
  function update(fn) {
    changed.current = true;
    setDraft(fn);
  }
  useEffect(() => {
    if (!changed.current || saved.current) return;
    const t = setTimeout(() => change("drafts", draftKey, draft), 500);
    return () => clearTimeout(t);
  }, [draft]);
  useEffect(
    () => () => {
      if (changed.current && !saved.current)
        change("drafts", draftKey, live.current);
    },
    [],
  );
  // Leaving the Create page asks first, then wipes the draft so the next
  // visit starts fresh. Saving or creating the set skips this, and so does
  // opening Settings: the draft is kept and Settings links back to it.
  function discard() {
    saved.current = true;
    change("drafts", draftKey, null);
  }
  useEffect(() => {
    if (original) return;
    return guardLeave((path) => {
      if (saved.current || path.startsWith("/create") || path.startsWith("/settings")) return false;
      if (!hasWork(live.current)) {
        discard();
        return false;
      }
      setLeaving(path);
      return true;
    });
  }, []);
  // Cards the AI just rewrote glow for a moment.
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2600);
    return () => clearTimeout(t);
  }, [flash]);
  const field = (k, v) => update((d) => ({ ...d, [k]: v })),
    cards = (fn) => update((d) => ({ ...d, cards: fn(d.cards) }));
  const cardField = (key, k, value) =>
    cards((arr) => arr.map((c) => (c.id === key ? { ...c, [k]: value } : c)));
  function create(practice) {
    setError("");
    const complete = draft.cards.filter(
      (c) => c.term.trim() || c.definition.trim(),
    );
    if (
      !draft.title.trim() ||
      complete.length < 1 ||
      complete.some((c) => !c.term.trim() || !c.definition.trim())
    )
      return setError(
        "Give the set a title and fill in both sides of each card.",
      );
    const s = {
      ...draft,
      title: draft.title.trim(),
      cards: complete.map((c) => ({
        ...c,
        term: c.term.trim(),
        definition: c.definition.trim(),
        notes: c.notes?.trim() || undefined,
      })),
    };
    saved.current = true;
    change("sets", s.id, s);
    change("drafts", draftKey, null);
    notify(original ? "Changes saved." : "Flashcard set created.");
    go("/" + (practice ? "learn" : "set") + "/" + s.id);
  }
  function open(name) {
    setText("");
    setError("");
    setModal(name);
  }
  function append(pairs) {
    cards((arr) => [...arr.filter((c) => c.term || c.definition), ...pairs]);
    setModal("");
  }
  // Settings → Creating sets: the browser's spell check, autocorrect and
  // automatic capitals stay off in card fields unless turned on there.
  const typing = pref("cardAutocorrect")
    ? {}
    : { spellCheck: false, autoCorrect: "off", autoCapitalize: "off", autoComplete: "off" };
  const current = draft.cards.find((c) => c.id === selected),
    mixed =
      draft.termLang &&
      draft.definitionLang &&
      draft.termLang.slice(0, 2) !== draft.definitionLang.slice(0, 2);
  // The set page's sentence menu, driven by the draft instead of a saved set.
  const sentenceControl = {
    enabled: !!draft.sentences?.enabled,
    language: !!draft.sentences?.language,
    fresh: !!draft.sentences?.fresh,
    busy: false,
    progress: { done: 0, total: 0 },
    count: draft.cards.filter((c) => c.term.trim()).length || 1,
    nudge: mixed && !draft.sentences?.language ? "Your two sides use different languages. Turn this on?" : "",
    offline: !ai.chat,
    update: (patch) => field("sentences", { ...draft.sentences, ...patch, auto: false }),
  };
  return (
    <main className="editor page">
      <div className="row between wrap">
        <h1>
          {original ? "Edit flashcard set" : "Create a new flashcard set"}
        </h1>
        <div className="row">
          <Button kind="tint" onClick={() => create(true)}>
            {original ? "Save and practice" : "Create and practice"}
          </Button>
          <Button kind="primary" onClick={() => create(false)}>
            {original ? "Save" : "Create"}
          </Button>
        </div>
      </div>
      {aiOpen && (
        <AiCreate
          draft={draft}
          update={update}
          isNew={!original}
          autoFocus={aiFocus}
          onClose={original ? () => setAiOpen(false) : undefined}
          onEdited={(ids) => setFlash(new Set(ids))}
        />
      )}
      <div className="editor-meta">
        <label>
          Title
          <input
            placeholder="Enter a title, like “Greek Pronouns”"
            value={draft.title}
            onChange={(e) => field("title", e.target.value)}
          />
        </label>
        <GrowField
          className="meta-desc"
          placeholder="Add a description…"
          aria-label="Description"
          value={draft.description}
          onChange={(e) => field("description", e.target.value)}
        />
      </div>
      <div className="row wrap editor-options">
        <span className="pill">
          <Icon name="lock" size={15} /> Private
        </span>
        <select
          aria-label="Set folder"
          value={draft.folder || ""}
          onChange={(e) => field("folder", e.target.value)}
        >
          <option value="">No folder</option>
          {list("folders").map((f) => (
            <option key={f.name}>{f.name}</option>
          ))}
        </select>
        {["term", "definition"].map((side) => (
          <label className="lang-pick" key={side}>
            <Icon name="volume" size={15} />
            <span className="sr-only">{side === "term" ? "Term" : "Definition"} language</span>
            <select
              value={draft[side + "Lang"] || ""}
              onChange={(e) =>
                update((d) => {
                  // A language the user picks is theirs; the AI won't change it.
                  const next = {
                    ...d,
                    [side + "Lang"]: e.target.value,
                    langPicked: { ...d.langPicked, [side]: !!e.target.value },
                  };
                  // Settings → AI: picking two different languages turns on
                  // example sentences, unless the set already decided.
                  if (
                    !d.sentences &&
                    pref("autoSentences") &&
                    next.termLang &&
                    next.definitionLang &&
                    next.termLang.slice(0, 2) !== next.definitionLang.slice(0, 2)
                  )
                    next.sentences = { enabled: true, language: true, fresh: !!pref("freshSentences"), auto: true };
                  return next;
                })
              }
            >
              {languages.map(([code, label]) => (
                <option key={code} value={code}>
                  {(side === "term" ? "Term: " : "Definition: ") + label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <SentenceMenu sentences={sentenceControl} align="start" />
        <AnswerMenu on={!!draft.commaAnswers} onChange={(v) => field("commaAnswers", v)} />
      </div>
      <div className="row between wrap editor-bar">
        <div className="row">
          <Button icon="plus" onClick={() => open("Import terms")}>
            Import
          </Button>
          {original && !aiOpen && (
            <Button icon="spark" className="ai-btn" onClick={() => setAiOpen(true)}>
              Ask AI
            </Button>
          )}
          <Button icon="plus" onClick={() => open("Add diagram")}>
            {draft.diagram ? "Edit diagram" : "Add diagram"}
          </Button>
          {!original && (
            <Button
              icon="trash"
              kind="danger"
              disabled={!draft.cards.some(cardHasWork)}
              onClick={() => setClearing(true)}
            >
              Delete all
            </Button>
          )}
        </div>
        <div className="row">
          <div className="switch-label">
            <span>Suggestions</span>
            <Switch label="Suggestions" checked={suggestions} onChange={setSuggestions} />
          </div>
          <Tool
            icon="search"
            label="Find and replace"
            onClick={() => open("Find and replace")}
          />
          <Tool
            icon="swap"
            label="Swap terms and definitions"
            onClick={() =>
              cards((a) =>
                a.map((c) => ({
                  ...c,
                  term: c.definition,
                  definition: c.term,
                  termImage: c.definitionImage,
                  definitionImage: c.termImage,
                  termStyle: c.definitionStyle,
                  definitionStyle: c.termStyle,
                })),
              )
            }
          />
          <Tool
            icon="keyboard"
            label="Keyboard shortcuts"
            onClick={() => open("Keyboard shortcuts")}
          />
        </div>
      </div>
      {error && !modal && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <datalist id="term-hints">
        {[
          ...new Set(list("sets").flatMap((s) => s.cards.map((c) => c.term))),
        ].map((t) => (
          <option key={t}>{t}</option>
        ))}
      </datalist>
      {draft.cards.map((c, i) => (
        <section
          className={"edit-card" + (flash?.has(c.id) ? " ai-edited" : "")}
          key={c.id}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (!start.current || start.current === c.id) return;
            cards((a) => {
              const b = [...a];
              b.splice(
                i,
                0,
                b.splice(
                  b.findIndex((x) => x.id === start.current),
                  1,
                )[0],
              );
              return b;
            });
            start.current = null;
          }}
        >
          <div className="row between">
            <strong>{i + 1}</strong>
            <div className="row">
              <Tool
                icon="settings"
                label={"Card " + (i + 1) + " options"}
                onClick={() => {
                  select(c.id);
                  open("Card options");
                }}
              />
              <button
                className="tool drag"
                aria-label="Drag to reorder"
                draggable
                onDragStart={() => (start.current = c.id)}
              >
                <Icon name="grip" />
              </button>
              <Tool
                icon="trash"
                label={"Remove card " + (i + 1)}
                onClick={() =>
                  cards((a) =>
                    a.length === 1
                      ? [emptyCard()]
                      : a.filter((x) => x.id !== c.id),
                  )
                }
              />
            </div>
          </div>
          <div className="fields">
            <ImageField
              label={"Term image " + (i + 1)}
              value={c.termImage}
              onChange={(v) => cardField(c.id, "termImage", v)}
            />
            {[
              ["term", "input"],
              ["definition", GrowField],
            ].map(([k, Field]) => (
              <label key={k}>
                <Field
                  {...typing}
                  style={c[k + "Style"]}
                  aria-label={k + " " + (i + 1)}
                  placeholder={"Enter " + k}
                  list={suggestions && k === "term" ? "term-hints" : undefined}
                  value={c[k]}
                  onFocus={() => (k === "definition" ? suggestFor(c) : setSuggest(null))}
                  onChange={(e) => cardField(c.id, k, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      cards((a) => [...a, emptyCard()]);
                    }
                  }}
                />
                <small>
                  {k.toUpperCase()}
                  {draft.commaAnswers && answerParts(c[k]).length > 1 && (
                    <span className="answer-count"> · {answerParts(c[k]).length} answers</span>
                  )}
                </small>
              </label>
            ))}
            <ImageField
              label={"Definition image " + (i + 1)}
              value={c.definitionImage}
              onChange={(v) => cardField(c.id, "definitionImage", v)}
            />
          </div>
          {c.notes?.trim() && (
            <button
              type="button"
              className="edit-note"
              title="Edit notes"
              onClick={() => {
                select(c.id);
                open("Card options");
              }}
            >
              <Icon name="note" size={15} />
              <span>{c.notes.trim()}</span>
            </button>
          )}
          {suggest?.cardId === c.id &&
            suggest.term === c.term.trim() &&
            (!c.definition.trim() || suggest.items.some((d) => hasPick(c.definition, d))) && (
              <div className="suggest-row" aria-live="polite">
                <span className="suggest-label">
                  <Icon name="spark" size={15} />
                  {suggest.busy
                    ? "Finding definitions…"
                    : !suggest.items.length
                      ? "No suggestions"
                      : "Suggestions"}
                </span>
                {suggest.items.map((d) => {
                  const on = hasPick(c.definition, d);
                  return (
                    <button
                      key={d}
                      type="button"
                      className={"suggest-chip" + (on ? " on" : "")}
                      aria-pressed={on}
                      title={on ? "Take it out of the definition" : "Add it to the definition"}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => cardField(c.id, "definition", togglePick(c.definition, d))}
                    >
                      {on && <Icon name="check" size={14} />}
                      {d}
                    </button>
                  );
                })}
              </div>
            )}
        </section>
      ))}
      <div className="center">
        <Button onClick={() => cards((a) => [...a, emptyCard()])}>
          Add a card
        </Button>
      </div>
      {leaving && (
        <Confirm
          title="Discard this set?"
          body={(() => {
            const n = draft.cards.filter(cardHasWork).length;
            const lost = [n && n + (n === 1 ? " card" : " cards"), draft.title.trim() && "the title"].filter(Boolean);
            return (
              "If you leave now, you’ll lose " +
              (lost.join(" and ") || "what you’ve entered") +
              ". You’ll start with a blank set next time."
            );
          })()}
          action="Discard and leave"
          cancel="Keep editing"
          onConfirm={() => {
            const path = leaving;
            discard();
            go(path);
          }}
          close={() => setLeaving(null)}
        />
      )}
      {clearing && (
        <Confirm
          title="Delete all cards?"
          body={(() => {
            const n = draft.cards.filter(cardHasWork).length;
            return (
              (n === 1 ? "This removes the card" : "This removes all " + n + " cards") +
              " from this set. The title and settings stay. You can’t undo this."
            );
          })()}
          action="Delete all"
          onConfirm={() => {
            setSuggest(null);
            cards(() => [emptyCard(), emptyCard()]);
            notify("All cards deleted.");
          }}
          close={() => setClearing(false)}
        />
      )}
      {modal && (
        <Modal
          title={modal}
          close={() => setModal("")}
          wide={modal === "Add diagram"}
        >
          {modal === "Import terms" && (
            <>
              <label className="form-label">
                One term and definition per line
                <textarea
                  rows="8"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={"οὗτος: this one\nταύτης: of this one"}
                />
              </label>
              <label className="file-link">
                <Icon name="upload" /> Upload document
                <input
                  type="file"
                  accept=".txt,.md,.tsv,.csv,.srt,.vtt,.pdf,.docx"
                  onChange={async (e) => {
                    try {
                      if (e.target.files[0])
                        setText(await readFileText(e.target.files[0]));
                    } catch (e) {
                      setError(e.message);
                    }
                  }}
                />
              </label>
                <>
                <label className="form-label">
                  Between term and definition
                  <select
                    value={delim}
                    onChange={(e) => setDelim(e.target.value)}
                  >
                    <option value="auto">Detect separator</option>
                    <option value={"\t"}>Tab</option>
                    <option value=",">Comma</option>
                    <option value=";">Semicolon</option>
                  </select>
                </label>
                <Button
                  kind="primary"
                  disabled={!parsePairs(text, delim).length}
                  onClick={() => append(parsePairs(text, delim))}
                >
                  Import {parsePairs(text, delim).length} cards
                </Button>
              </>

            </>
          )}
          {modal === "Find and replace" && (
            <>
              <input
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder="Find"
              />
              <input
                value={replacement}
                onChange={(e) => setReplacement(e.target.value)}
                placeholder="Replace with"
              />
              <Button
                kind="primary"
                disabled={!find}
                onClick={() => {
                  cards((a) =>
                    a.map((c) => ({
                      ...c,
                      term: c.term.replaceAll(find, replacement),
                      definition: c.definition.replaceAll(find, replacement),
                    })),
                  );
                  setModal("");
                }}
              >
                Replace all
              </Button>
            </>
          )}
          {modal === "Keyboard shortcuts" && (
            <p>
              Use Tab to move between fields. Press Control + Enter or Command +
              Enter to add a card.
            </p>
          )}
          {modal === "Card options" && current && (
            <>
              <label className="form-label">
                Additional notes
                <GrowField
                  {...typing}
                  className="grow-field notes-field"
                  value={current.notes || ""}
                  placeholder="A memory trick, how it’s used, an exception… Shown after you answer and on the back of the card."
                  onChange={(e) => cardField(selected, "notes", e.target.value)}
                />
              </label>
              {["term", "definition"].map((k) => (
                <div key={k}>
                  <h3>{k === "term" ? "Term" : "Definition"} formatting</h3>
                  <div className="row wrap">
                    {[
                      ["Bold", "fontWeight", "bold"],
                      ["Italic", "fontStyle", "italic"],
                      ["Underline", "textDecoration", "underline"],
                      ["Highlight", "backgroundColor", "#fff1a6"],
                    ].map(([label, prop, v]) => (
                      <Button
                        key={label}
                        kind={current[k + "Style"]?.[prop] ? "tint" : ""}
                        onClick={() =>
                          cardField(selected, k + "Style", {
                            ...current[k + "Style"],
                            [prop]: current[k + "Style"]?.[prop]
                              ? undefined
                              : v,
                          })
                        }
                      >
                        {label}
                      </Button>
                    ))}
                    {current[k + "Image"] && (
                      <Button
                        onClick={() => cardField(selected, k + "Image", null)}
                      >
                        Remove image
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              <label className="form-label">
                Custom wrong answers (one per line)
                <textarea
                  value={(current.distractors || []).join("\n")}
                  onChange={(e) =>
                    cardField(
                      selected,
                      "distractors",
                      e.target.value.split("\n"),
                    )
                  }
                />
              </label>
              <Recorder
                label="Record pronunciation"
                onRecorded={(v) => cardField(selected, "audio", v)}
              />
              {current.audio && <audio controls src={current.audio} />}
            </>
          )}
          {modal === "Add diagram" && (
            <>
              <p>
                Upload an image, choose a term, then click its location on the
                diagram.
              </p>
              <label className="file-link">
                <Icon name="image" /> Choose image
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    if (e.target.files[0])
                      field("diagram", {
                        image: await fileData(e.target.files[0]),
                        points: [],
                      });
                  }}
                />
              </label>
              {draft.diagram && (
                <>
                  <select
                    aria-label="Diagram term"
                    value={selected}
                    onChange={(e) => select(e.target.value)}
                  >
                    <option value="">Choose a term</option>
                    {draft.cards
                      .filter((c) => c.term)
                      .map((c) => (
                        <option value={c.id} key={c.id}>
                          {c.term}
                        </option>
                      ))}
                  </select>
                  <div
                    className="diagram"
                    onClick={(e) => {
                      if (!draft.cards.some((c) => c.id === selected)) return;
                      const b = e.currentTarget.getBoundingClientRect();
                      field("diagram", {
                        ...draft.diagram,
                        points: [
                          ...draft.diagram.points.filter(
                            (p) => p.id !== selected,
                          ),
                          {
                            id: selected,
                            x: (e.clientX - b.left) / b.width,
                            y: (e.clientY - b.top) / b.height,
                          },
                        ],
                      });
                    }}
                  >
                    <img src={draft.diagram.image} alt="Study diagram" />
                    {draft.diagram.points.map((p) => (
                      <i
                        style={{ left: p.x * 100 + "%", top: p.y * 100 + "%" }}
                        key={p.id}
                      >
                        {draft.cards.findIndex((c) => c.id === p.id) + 1}
                      </i>
                    ))}
                  </div>
                  <Button onClick={() => field("diagram", null)}>
                    Remove diagram
                  </Button>
                </>
              )}
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
    </main>
  );
}
