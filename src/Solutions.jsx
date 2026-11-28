import React, { useState } from "react";
import { useStudy } from "./store.jsx";
import { sampleSolutions } from "./seed.js";
import { Button, Modal, Tool } from "./ui.jsx";
import { id } from "./core.js";
export default function Solutions() {
  const { list, get, change } = useStudy(),
    [query, search] = useState(""),
    [saved, filter] = useState(false),
    [editing, edit] = useState(null);
  const items = [
    ...sampleSolutions.map((s, i) => ({ ...s, id: "example-" + i })),
    ...list("solutions"),
  ];
  const matches = items.filter(
    (s) =>
      (!saved || get("solution-stars", s.id)) &&
      [s.book, s.chapter, s.question]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  function form(s) {
    edit(
      s
        ? { ...s, body: s.steps.join("\n") }
        : { id: id(), book: "", chapter: "", question: "", body: "" },
    );
  }
  return (
    <main className="library page">
      <p className="eyebrow">Your library</p>
      <div className="row between wrap">
        <h1>Expert Solutions</h1>
        <Button icon="plus" onClick={() => form()}>
          Add worked solution
        </Button>
      </div>
      <p>
        Browse original worked examples or add exercises from your own notes.
      </p>
      <div className="row wrap">
        <input
          placeholder="Search a book, chapter, or question"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <Button
          icon="bookmark"
          kind={saved ? "tint" : ""}
          onClick={() => filter(!saved)}
        >
          Saved
        </Button>
      </div>
      {matches.map((s) => (
        <details key={s.id} className="panel">
          <summary>
            <small>
              {s.book} · {s.chapter}
            </small>
            <b>{s.question}</b>
          </summary>
          <ol>
            {s.steps.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ol>
          <div className="row">
            <Button
              icon="bookmark"
              onClick={() =>
                change(
                  "solution-stars",
                  s.id,
                  get("solution-stars", s.id) ? null : true,
                )
              }
            >
              {get("solution-stars", s.id)
                ? "Remove bookmark"
                : "Save solution"}
            </Button>
            {get("solutions", s.id) && (
              <Button icon="edit" onClick={() => form(s)}>
                Edit
              </Button>
            )}
          </div>
        </details>
      ))}
      {!matches.length && <p className="muted">No matching solutions.</p>}
      {editing && (
        <Modal title="Worked solution" close={() => edit(null)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const { body, ...data } = editing;
              change("solutions", data.id, {
                ...data,
                steps: body
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean),
              });
              edit(null);
            }}
          >
            {[
              ["book", "Book or course"],
              ["chapter", "Chapter"],
              ["question", "Question"],
            ].map(([k, label]) => (
              <label className="form-label" key={k}>
                {label}
                <input
                  required
                  value={editing[k]}
                  onChange={(e) => edit({ ...editing, [k]: e.target.value })}
                />
              </label>
            ))}
            <label className="form-label">
              Solution steps, one per line
              <textarea
                required
                rows="5"
                value={editing.body}
                onChange={(e) => edit({ ...editing, body: e.target.value })}
              />
            </label>
            <Button kind="primary">Save solution</Button>
          </form>
        </Modal>
      )}
    </main>
  );
}
