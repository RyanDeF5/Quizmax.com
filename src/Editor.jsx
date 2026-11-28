import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Button, Icon, Modal, Tool } from "./ui.jsx";
import {
  emptyCard,
  go,
  id,
  parsePairs,
  fileData,
  readFileText,
  fromNotes,
  routeFor,
} from "./core.js";
import { generate, Recorder } from "./material.jsx";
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
export default function Editor({ setId }) {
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
        cards: [emptyCard(), emptyCard()],
      },
  );
  const [modal, setModal] = useState(""),
    [text, setText] = useState(""),
    [delim, setDelim] = useState("auto"),
    [selected, select] = useState(""),
    [suggestions, setSuggestions] = useState(true),
    [find, setFind] = useState(""),
    [replacement, setReplacement] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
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
  async function make() {
    setBusy(true);
    try {
      const result = await generate("cards", text);
      const pairs = (result?.cards || fromNotes(text))
        .filter((c) => c.term && c.definition)
        .map((c) => ({ ...c, id: id() }));
      if (!pairs.length)
        throw Error("Add a definition or complete sentence to make cards.");
      append(pairs);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const current = draft.cards.find((c) => c.id === selected);
  return (
    <main className="editor page">
      <div className="row between wrap">
        <h1>
          {original ? "Edit flashcard set" : "Create a new flashcard set"}
        </h1>
        <div className="row">
          <Button kind="tint" onClick={() => create(false)}>
            {original ? "Save" : "Create"}
          </Button>
          <Button kind="primary" onClick={() => create(true)}>
            {original ? "Save and practice" : "Create and practice"}
          </Button>
        </div>
      </div>
      <div className="row">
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
      </div>
      <div className="editor-meta">
        <label>
          Title
          <input
            placeholder="Enter a title, like “Greek Pronouns”"
            value={draft.title}
            onChange={(e) => field("title", e.target.value)}
          />
        </label>
        <textarea
          placeholder="Add a description…"
          aria-label="Description"
          value={draft.description}
          onChange={(e) => field("description", e.target.value)}
        />
      </div>
      <div className="row between wrap editor-bar">
        <div className="row">
          <Button icon="plus" onClick={() => open("Import terms")}>
            Import
          </Button>
          <Button icon="plus" onClick={() => open("Add diagram")}>
            {draft.diagram ? "Edit diagram" : "Add diagram"}
          </Button>
        </div>
        <div className="row">
          <label className="switch-label">
            Suggestions{" "}
            <input
              type="checkbox"
              checked={suggestions}
              onChange={(e) => setSuggestions(e.target.checked)}
            />
          </label>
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
          className="edit-card"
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
            {["term", "definition"].map((k) => (
              <label key={k}>
                <input
                  style={c[k + "Style"]}
                  aria-label={k + " " + (i + 1)}
                  placeholder={"Enter " + k}
                  list={suggestions && k === "term" ? "term-hints" : undefined}
                  value={c[k]}
                  onChange={(e) => cardField(c.id, k, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      cards((a) => [...a, emptyCard()]);
                    }
                  }}
                />
                <small>{k.toUpperCase()}</small>
              </label>
            ))}
            <ImageField
              label={"Definition image " + (i + 1)}
              value={c.definitionImage}
              onChange={(v) => cardField(c.id, "definitionImage", v)}
            />
          </div>
        </section>
      ))}
      <div className="center">
        <Button onClick={() => cards((a) => [...a, emptyCard()])}>
          Add a card
        </Button>
      </div>
      <button
        className="composer"
        onClick={() => open("Make cards from notes")}
      >
        <span>Enter a prompt, paste notes or upload a document.</span>
        <span className="row">
          <span className="round-add">+</span>
          <span className="pill">
            <Icon name="spark" size={15} /> Create from notes
          </span>
        </span>
      </button>
      {modal && (
        <Modal
          title={modal}
          close={() => setModal("")}
          wide={modal === "Add diagram"}
        >
          {(modal === "Import terms" || modal === "Make cards from notes") && (
            <>
              <label className="form-label">
                {modal === "Import terms"
                  ? "One term and definition per line"
                  : "Study material"}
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
              {modal === "Import terms" ? (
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
              ) : (
                <Button
                  kind="primary"
                  disabled={!text.trim() || busy}
                  onClick={make}
                >
                  {busy ? "Creating…" : "Generate cards"}
                </Button>
              )}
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
