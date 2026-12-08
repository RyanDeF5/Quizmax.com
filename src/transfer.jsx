import React, { useMemo, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Button, Icon, Modal } from "./ui.jsx";
import { download, id } from "./core.js";
import {
  cardsFromFile,
  parseImport,
  setAsCSV,
  setAsText,
  slug,
} from "./formats.js";

// Per-set import and export: plain text (term ⇥ definition), CSV, Quizmax JSON
// and the clipboard out; pasted text or a .txt/.tsv/.csv/.json file in.
export async function exportSet(set, format, notify) {
  const name = slug(set.title);
  if (format === "txt")
    download(name + ".txt", setAsText(set), "text/plain;charset=utf-8");
  else if (format === "csv")
    download(name + ".csv", "﻿" + setAsCSV(set), "text/csv;charset=utf-8");
  else if (format === "json")
    download(name + ".json", JSON.stringify(set, null, 2));
  else {
    try {
      await navigator.clipboard.writeText(setAsText(set));
      notify?.(
        "Copied " +
          set.cards.length +
          " terms. Paste them anywhere, including Quizlet’s import box.",
      );
      return;
    } catch {
      notify?.("The clipboard is unavailable. Download a text file instead.");
      return;
    }
  }
  notify?.("Exported " + set.cards.length + " terms.");
}

export function transferMenu(set, { notify, openImport }) {
  return [
    { heading: "Export" },
    {
      label: "Text file (term ⇥ definition)",
      icon: "file",
      onClick: () => exportSet(set, "txt", notify),
    },
    {
      label: "Spreadsheet (CSV)",
      icon: "grid",
      onClick: () => exportSet(set, "csv", notify),
    },
    {
      label: "Quizmax file (JSON, keeps images)",
      icon: "download",
      onClick: () => exportSet(set, "json", notify),
    },
    {
      label: "Copy terms to clipboard",
      icon: "copy",
      onClick: () => exportSet(set, "copy", notify),
    },
    "divider",
    { heading: "Import" },
    {
      label: "Import terms into this set…",
      icon: "upload",
      onClick: openImport,
    },
  ];
}

export function ImportDialog({ set, close }) {
  const { change, notify } = useStudy(),
    [text, setText] = useState(""),
    [between, setBetween] = useState("tab"),
    [rows, setRows] = useState("line"),
    [custom, setCustom] = useState({ between: "", rows: "" }),
    [fileCards, setFileCards] = useState(null),
    [fileName, setFileName] = useState(""),
    [replace, setReplace] = useState(false),
    [error, setError] = useState(""),
    file = useRef();
  const parsed = useMemo(
    () => fileCards || parseImport(text, between, rows, custom),
    [fileCards, text, between, rows, custom],
  );
  const key = (c) =>
      c.term.toLowerCase() + "\u0000" + c.definition.toLowerCase(),
    existing = new Set(replace ? [] : set.cards.map(key)),
    fresh = [],
    seen = new Set(existing);
  for (const c of parsed)
    if (!seen.has(key(c))) {
      seen.add(key(c));
      fresh.push(c);
    }
  const skipped = parsed.length - fresh.length;
  async function pick(e) {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    setError("");
    try {
      const body = await f.text();
      if (/\.(json|csv)$/i.test(f.name)) {
        setFileCards(cardsFromFile(f.name, body));
        setFileName(f.name);
      } else {
        setFileCards(null);
        setFileName("");
        setText(body);
        if (!body.includes("\t") && body.includes(" - ")) setBetween("dash");
      }
    } catch (x) {
      setError(x.message || "That file could not be read.");
    }
  }
  function apply() {
    const cards = fresh.map(({ id: _old, ...c }) => ({ ...c, id: id() }));
    if (!cards.length) return;
    const next = { ...set, cards: replace ? cards : [...set.cards, ...cards] };
    if (replace && next.diagram) next.diagram = { ...next.diagram, points: [] };
    change("sets", set.id, next);
    notify(
      (replace ? "Replaced the set with " : "Added ") +
        cards.length +
        (cards.length === 1 ? " term" : " terms") +
        (skipped
          ? " · " +
            skipped +
            " duplicate" +
            (skipped === 1 ? "" : "s") +
            " skipped"
          : "") +
        ".",
    );
    close();
  }
  return (
    <Modal title={"Import into “" + set.title + "”"} close={close} wide>
      <div className="stack import-dialog">
        {fileCards ? (
          <div className="file-chip">
            <Icon name="file" />
            <span>
              <strong>{fileName}</strong>
              <small>{fileCards.length} terms found</small>
            </span>
            <Button
              kind="text"
              onClick={() => (setFileCards(null), setFileName(""))}
            >
              Remove
            </Button>
          </div>
        ) : (
          <>
            <label className="form-label">
              Paste your data
              <textarea
                rows="7"
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  "Word 1\tDefinition 1\nWord 2\tDefinition 2\nWord 3\tDefinition 3"
                }
              />
            </label>
            <div className="import-options">
              <fieldset>
                <legend>Between term and definition</legend>
                {[
                  ["tab", "Tab"],
                  ["comma", "Comma"],
                  ["dash", "Dash ( - )"],
                  ["colon", "Colon"],
                  ["custom", "Custom"],
                ].map(([v, label]) => (
                  <label className="radio-label" key={v}>
                    <input
                      type="radio"
                      name="between"
                      checked={between === v}
                      onChange={() => setBetween(v)}
                    />
                    {label}
                  </label>
                ))}
                {between === "custom" && (
                  <input
                    aria-label="Custom separator between term and definition"
                    placeholder="e.g. ="
                    value={custom.between}
                    onChange={(e) =>
                      setCustom({ ...custom, between: e.target.value })
                    }
                  />
                )}
              </fieldset>
              <fieldset>
                <legend>Between cards</legend>
                {[
                  ["line", "New line"],
                  ["semicolon", "Semicolon"],
                  ["custom", "Custom"],
                ].map(([v, label]) => (
                  <label className="radio-label" key={v}>
                    <input
                      type="radio"
                      name="rows"
                      checked={rows === v}
                      onChange={() => setRows(v)}
                    />
                    {label}
                  </label>
                ))}
                {rows === "custom" && (
                  <input
                    aria-label="Custom separator between cards"
                    placeholder="e.g. |"
                    value={custom.rows}
                    onChange={(e) =>
                      setCustom({ ...custom, rows: e.target.value })
                    }
                  />
                )}
              </fieldset>
            </div>
          </>
        )}
        <div className="row wrap between">
          <button
            className="file-link"
            type="button"
            onClick={() => file.current.click()}
          >
            <Icon name="upload" /> Upload a .txt, .csv, .tsv or .json file
          </button>
          <input
            hidden
            type="file"
            ref={file}
            accept=".txt,.tsv,.csv,.json,.md"
            onChange={pick}
          />
          <label className="check-label">
            <input
              type="checkbox"
              checked={replace}
              onChange={(e) => setReplace(e.target.checked)}
            />
            Replace all {set.cards.length} existing cards
          </label>
        </div>
        {replace && (
          <p className="warn-note">
            Replacing removes the current cards and their study progress.
          </p>
        )}
        {parsed.length > 0 && (
          <div className="import-preview" aria-label="Preview">
            <p className="eyebrow">
              Preview · {fresh.length} new
              {skipped ? " · " + skipped + " already in the set" : ""}
            </p>
            {parsed.slice(0, 6).map((c, i) => (
              <div className="preview-row" key={i}>
                <strong>{c.term}</strong>
                <span>{c.definition}</span>
              </div>
            ))}
            {parsed.length > 6 && (
              <small className="muted">…and {parsed.length - 6} more</small>
            )}
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row end">
          <Button onClick={close}>Cancel</Button>
          <Button kind="primary" disabled={!fresh.length} onClick={apply}>
            {replace ? "Replace with " : "Import "}
            {fresh.length} {fresh.length === 1 ? "term" : "terms"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
