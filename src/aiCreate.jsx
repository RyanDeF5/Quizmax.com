import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Icon } from "./ui.jsx";
import { detectLanguage, id, languages, readFileText } from "./core.js";
import { generate } from "./material.jsx";
import { aiStatus } from "./ai.js";
import { pref } from "./prefs.js";
import { estimateSeconds, finishJob, formatSeconds, recordSpeed, trackJob } from "./jobs.js";

// "Create with AI": describe a topic (or attach notes) and the AI model plans
// the set itself (title, languages and how many terms it needs), then writes
// the definitions in parallel batches. Cards appear in the editor in order as
// they are written. Once a set has cards, the same box also takes requests to
// change them ("make the definitions shorter"), which can be undone.
const BATCH = 10,
  EDIT_BATCH = 15,
  PARALLEL = 2,
  MAX_TERMS = 100,
  NOTES_LIMIT = 20000;
const examples = [
  "Photosynthesis for 9th grade biology",
  "Common Spanish verbs for travel",
  "Newton’s laws and key physics terms",
];
// "es", "es-es", "gr" or "Greek" → a code from the app's language list.
// Anything else (like "detect from the cards") is not a language.
const aliases = { gr: "el", grc: "el" };
function langCode(value) {
  const v = String(value || "").trim().toLowerCase().replace("_", "-");
  if (!v) return "";
  const named = languages.find(([c, label]) => c && label.toLowerCase().split(" (")[0] === v);
  if (named) return named[0];
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(v)) return "";
  const head = aliases[v.split("-")[0]] || v.split("-")[0];
  return (
    languages.find(([c]) => c && c.toLowerCase() === v)?.[0] ||
    languages.find(([c]) => c && c.split("-")[0].toLowerCase() === head)?.[0] ||
    ""
  );
}
const langName = (code) => languages.find(([c]) => c === code)?.[1] || "";
// Local models sometimes slip Cyrillic letters into Greek words ("Γамμα").
// In a word that mixes the two scripts, swap them for the Greek letters.
const cyrillicToGreek = { а: "α", б: "β", в: "β", г: "γ", д: "δ", е: "ε", з: "ζ", и: "ι", й: "ι", к: "κ", л: "λ", м: "μ", н: "ν", о: "ο", п: "π", р: "ρ", с: "σ", т: "τ", у: "υ", ф: "φ", х: "χ", ы: "υ", А: "Α", Б: "Β", В: "Β", Г: "Γ", Д: "Δ", Е: "Ε", З: "Ζ", И: "Ι", К: "Κ", Л: "Λ", М: "Μ", Н: "Ν", О: "Ο", П: "Π", Р: "Ρ", С: "Σ", Т: "Τ", У: "Υ", Ф: "Φ", Х: "Χ" };
const fixScripts = (text) =>
  text.replace(/\S+/g, (w) =>
    /[\u0370-\u03ff\u1f00-\u1fff]/.test(w) && /[\u0400-\u04ff]/.test(w)
      ? w.replace(/[\u0400-\u04ff]/g, (ch) => cyrillicToGreek[ch] || ch)
      : w,
  );
const clean = (s) => fixScripts(String(s || "").trim());
// Language pickers belong to the user. A language the AI filled in is only a
// guess: later runs may replace it, and the cards actually written correct it.
// One the user picked (langPicked) is never changed unless they ask the AI to.
const picked = (d, side) => !!d.langPicked?.[side];
const sides = ["term", "definition"];
function applyLangs(d, codes, force = false) {
  const next = { ...d };
  for (const side of sides) {
    const code = langCode(codes[side]);
    if (code && (force || !picked(d, side))) next[side + "Lang"] = code;
  }
  return next;
}
// Scripts are detected reliably (Greek, Cyrillic, Japanese…); Latin-script
// languages are not, so those are never overruled by detection.
const SCRIPT_LANGS = ["el", "ru", "he", "ar", "hi", "ja", "ko", "zh"];
function matchLangs(d) {
  const filled = d.cards.filter((c) => c.term.trim() && c.definition.trim());
  if (!filled.length) return d;
  const next = { ...d };
  for (const side of sides) {
    if (picked(d, side)) continue;
    const found = detectLanguage(filled.map((c) => c[side]).join(" ")).slice(0, 2),
      current = (d[side + "Lang"] || "").slice(0, 2);
    if (SCRIPT_LANGS.includes(found) && found !== current) next[side + "Lang"] = langCode(found);
    else if (SCRIPT_LANGS.includes(current) && !SCRIPT_LANGS.includes(found)) next[side + "Lang"] = "";
  }
  // Sentences switched on automatically for a two-language set go off again
  // once both sides turn out to be the same language.
  if (next.sentences?.auto && next.termLang && next.termLang.slice(0, 2) === next.definitionLang?.slice(0, 2))
    next.sentences = undefined;
  return next;
}

export function AiCreate({ draft, update, isNew, autoFocus = false, onClose, onEdited }) {
  const { notify } = useStudy(),
    [prompt, setPrompt] = useState(""),
    [notes, setNotes] = useState(null),
    [busy, setBusy] = useState(null),
    [error, setError] = useState(""),
    [online, setOnline] = useState(true),
    [ran, setRan] = useState(false),
    [undo, setUndo] = useState(null),
    stop = useRef(false),
    box = useRef(),
    live = useRef(draft);
  live.current = draft;
  const jobId = "create:" + draft.id;
  useEffect(() => {
    aiStatus().then((s) => setOnline(!!s.chat));
    if (autoFocus) box.current?.focus();
    return () => {
      stop.current = true;
      finishJob(jobId);
    };
  }, []);
  // The prompt box grows with what is typed or pasted, up to a limit.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }, [prompt]);

  async function attach(file) {
    if (!file) return;
    setError("");
    try {
      const text = clean(await readFileText(file));
      if (!text) throw Error("That document has no readable text.");
      setNotes({ name: file.name, text: text.slice(0, NOTES_LIMIT) });
    } catch (e) {
      setError(e.message || "Couldn’t read that document.");
    }
  }

  // Apply a change request to the cards already in the set, in batches.
  async function revise(instruction) {
    const snapshot = { termLang: live.current.termLang, definitionLang: live.current.definitionLang },
      before = live.current.cards,
      numbered = before
        .map((c, i) => ({ n: i + 1, id: c.id, term: c.term.trim(), definition: c.definition.trim() }))
        .filter((c) => c.term || c.definition),
      byN = new Map(numbered.map((c) => [c.n, c])),
      batches = [];
    for (let i = 0; i < numbered.length; i += EDIT_BATCH) batches.push(numbered.slice(i, i + EDIT_BATCH));
    const total = numbered.length,
      edited = new Set(),
      removed = new Set();
    let checked = 0,
      failure = null;
    setBusy({ stage: "edit", done: 0, total });
    trackJob(jobId, { label: "Editing flashcards", total, done: 0, parallel: PARALLEL });
    const queue = [...batches];
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL, batches.length) }, async () => {
        while (queue.length && !stop.current) {
          const batch = queue.shift(),
            started = Date.now();
          try {
            const d = live.current,
              r = await generate(
                "reviseSet",
                JSON.stringify({
                  instruction,
                  setTitle: d.title,
                  termLanguage: (picked(d, "term") && langName(d.termLang)) || "detect from the cards",
                  definitionLanguage: (picked(d, "definition") && langName(d.definitionLang)) || "detect from the cards",
                  cards: batch.map(({ n, term, definition }) => ({ n, term, definition })),
                }),
              );
            recordSpeed(batch.length, (Date.now() - started) / PARALLEL);
            if (stop.current) break;
            const changes = new Map(),
              // Models name the delete list differently; accept the usual ones.
              gone = [r?.remove, r?.delete, r?.removed, r?.deleted].find(Array.isArray) || [];
            for (const c of Array.isArray(r) ? r : r?.cards || []) {
              const card = byN.get(Number(c?.n));
              if (!card || !batch.includes(card)) continue;
              if (c.remove === true || c.delete === true || c.deleted === true) {
                gone.push(c.n);
                continue;
              }
              const term = clean(c.term) || card.term,
                definition = clean(c.definition) || card.definition;
              if (term !== card.term || definition !== card.definition) changes.set(card.id, { term, definition });
            }
            const drop = new Set(
              gone
                .map((n) => byN.get(Number(typeof n === "object" ? n?.n : n)))
                .filter((c) => c && batch.includes(c))
                .map((c) => c.id),
            );
            // The student asked for a side in another language: follow it.
            if (changes.size && r && !Array.isArray(r) && (r.termLanguage || r.definitionLanguage))
              update((d) => applyLangs(d, { term: r.termLanguage, definition: r.definitionLanguage }, true));
            changes.forEach((_, k) => edited.add(k));
            drop.forEach((k) => removed.add(k));
            if (changes.size || drop.size)
              update((d) => {
                const kept = d.cards
                  .filter((c) => !drop.has(c.id))
                  .map((c) => (changes.has(c.id) ? { ...c, ...changes.get(c.id) } : c));
                return { ...d, cards: kept.length ? kept : [{ id: id(), term: "", definition: "" }] };
              });
          } catch (e) {
            failure = e;
          }
          checked += batch.length;
          setBusy({ stage: "edit", done: Math.min(total, checked), total });
          trackJob(jobId, { label: "Editing flashcards", total, done: Math.min(total, checked), parallel: PARALLEL });
        }
      }),
    );
    const changed = [...edited].filter((k) => !removed.has(k)).length;
    if (changed) update(matchLangs);
    if (!changed && !removed.size) {
      if (failure && !stop.current) throw failure;
      if (!stop.current) setError("No cards needed changing. Try saying which cards and what to change.");
      return;
    }
    const parts = [
      changed && changed + (changed === 1 ? " card changed" : " cards changed"),
      removed.size && removed.size + (removed.size === 1 ? " card removed" : " cards removed"),
    ].filter(Boolean);
    setRan(true);
    setPrompt("");
    setNotes(null);
    setUndo({ cards: before, ...snapshot, message: parts.join(", ") + (stop.current ? " before you stopped" : "") + "." });
    onEdited?.([...edited]);
  }

  async function run() {
    const topic = prompt.trim();
    if ((!topic && !notes) || busy) return;
    const material = [topic, notes && "Notes:\n" + notes.text].filter(Boolean).join("\n\n");
    stop.current = false;
    setError("");
    setUndo(null);
    const known = new Set(live.current.cards.map((c) => clean(c.term).toLowerCase()).filter(Boolean));
    let written = 0;
    setBusy({ stage: "plan" });
    trackJob(jobId, { label: "Planning the set", total: 1, done: 0, parallel: 1 });
    try {
      // 1. The plan: title, languages and the terms the set needs.
      const t0 = Date.now(),
        d0 = live.current,
        plan = await generate(
          "planSet",
          JSON.stringify({
            prompt: material,
            existing: [...known].slice(-200),
            current: {
              termLanguage: picked(d0, "term") ? langName(d0.termLang) : "",
              definitionLanguage: picked(d0, "definition") ? langName(d0.definitionLang) : "",
            },
          }),
        );
      if (!plan) throw Error("The AI model is offline. Check Settings → AI.");
      if (plan.intent === "edit" && known.size) return await revise(material);
      const terms = [];
      for (const t of Array.isArray(plan) ? plan : plan.terms || []) {
        const term = clean(typeof t === "string" ? t : t?.term);
        if (term && !known.has(term.toLowerCase()) && terms.length < MAX_TERMS) {
          known.add(term.toLowerCase());
          terms.push(term);
        }
      }
      // Nothing new to add to a set that has cards: it was a change request.
      if (!terms.length && known.size) return await revise(material);
      if (!terms.length) throw Error("The AI didn’t plan any cards. Try describing the topic differently.");
      recordSpeed(Math.max(1, terms.length / 4), Date.now() - t0);
      const langOf = (side) =>
          (picked(live.current, side) && live.current[side + "Lang"]) ||
          langCode(plan[side + "Language"]) ||
          live.current[side + "Lang"],
        termLang = langOf("term"),
        definitionLang = langOf("definition"),
        style = clean(plan.style);
      if (!Array.isArray(plan))
        update((d) => {
          const next = applyLangs(d, { term: plan.termLanguage, definition: plan.definitionLanguage });
          if (!d.title.trim() && plan.title) next.title = clean(plan.title).slice(0, 80);
          if (!d.description?.trim() && plan.description) next.description = clean(plan.description);
          // A language set: turn on example sentences with translations.
          if (
            !d.sentences &&
            pref("autoSentences") &&
            next.termLang &&
            next.definitionLang &&
            next.termLang.slice(0, 2) !== next.definitionLang.slice(0, 2)
          )
            next.sentences = { enabled: true, language: true, fresh: !!pref("freshSentences"), auto: true };
          return next;
        });

      // 2. Definitions, a few batches at a time, added to the set in order.
      const total = terms.length,
        batches = [];
      for (let i = 0; i < total; i += BATCH) batches.push(terms.slice(i, i + BATCH));
      setBusy({ stage: "write", done: 0, total });
      trackJob(jobId, { label: "Writing flashcards", total, done: 0, parallel: PARALLEL });
      const slots = batches.map(() => {
        let resolve;
        const promise = new Promise((r) => (resolve = r));
        return { promise, resolve };
      });
      let next = 0;
      const write = async (batch) => {
        const started = Date.now(),
          r = await generate(
            "createSet",
            JSON.stringify({
              prompt: material,
              setTitle: live.current.title || clean(plan.title),
              termLanguage: langName(termLang) || plan.termLanguage || "as the student's request shows",
              definitionLanguage: langName(definitionLang) || plan.definitionLanguage || "as the student's request shows",
              style: style || "as the student's request shows",
              example: plan.example?.term && plan.example?.definition ? plan.example : null,
              terms: batch,
            }),
          );
        recordSpeed(batch.length, (Date.now() - started) / PARALLEL);
        return (Array.isArray(r) ? r : r?.cards || [])
          .map((c) => ({ term: clean(c?.term), definition: clean(c?.definition) }))
          .filter((c) => c.term && c.definition);
      };
      const workers = Array.from({ length: Math.min(PARALLEL, batches.length) }, async () => {
        while (next < batches.length && !stop.current) {
          const i = next++;
          slots[i].resolve(await write(batches[i]).catch((e) => ({ error: e })));
        }
      });
      Promise.all(workers).then(() => slots.forEach((s) => s.resolve(null)));
      const seen = new Set(live.current.cards.map((c) => clean(c.term).toLowerCase()).filter(Boolean));
      let failure = null;
      for (const slot of slots) {
        const cards = await slot.promise;
        if (stop.current || !cards) break;
        if (cards.error) {
          failure = cards.error;
          continue;
        }
        const fresh = cards.filter((c) => !seen.has(c.term.toLowerCase()));
        fresh.forEach((c) => seen.add(c.term.toLowerCase()));
        written += fresh.length;
        if (fresh.length)
          update((d) => ({
            ...d,
            cards: [
              ...d.cards.filter((c) => c.term.trim() || c.definition.trim()),
              ...fresh.map((c) => ({ id: id(), ...c })),
            ],
          }));
        setBusy({ stage: "write", done: Math.min(total, written), total });
        trackJob(jobId, { label: "Writing flashcards", total, done: Math.min(total, written), parallel: PARALLEL });
      }
      if (written) {
        update(matchLangs);
        setRan(true);
        setPrompt("");
        setNotes(null);
        notify(
          written +
            (written === 1 ? " card" : " cards") +
            " written" +
            (stop.current ? " before you stopped" : "") +
            ". Review them, then press " +
            (isNew ? "Create." : "Save."),
        );
      } else if (!stop.current) throw failure || Error("The AI didn’t return any cards. Try again.");
    } catch (e) {
      setError(e.message || "The AI model couldn’t write this set. Try again.");
    } finally {
      finishJob(jobId);
      setBusy(null);
    }
  }

  const hasCards = draft.cards.some((c) => c.term.trim() || c.definition.trim()),
    ready = (prompt.trim() || notes) && online,
    counting = busy && busy.stage !== "plan",
    narrow = globalThis.matchMedia?.("(max-width: 640px)").matches,
    share = counting ? busy.done / busy.total : 0;
  return (
    <section className={"ai-compose" + (busy ? " busy" : "")} aria-label="Create with AI">
      <div className="ai-compose-box">
        <span className="ai-badge">
          <Icon name="spark" size={15} />
        </span>
        <textarea
          ref={box}
          rows="1"
          value={prompt}
          disabled={!!busy}
          aria-label="Describe what to study"
          placeholder={
            hasCards
              ? narrow
                ? "Add cards or ask for changes"
                : "Add cards or ask for changes, e.g. “make the definitions shorter”"
              : "Describe what to study, and AI writes the set"
          }
          onChange={(e) => {
            setPrompt(e.target.value);
            setUndo(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              run();
            }
          }}
        />
        <div className="ai-compose-actions">
          {!busy && (
            <label className="ai-attach" title="Use a document as notes">
              <Icon name="upload" size={17} />
              <span className="sr-only">Attach notes or a document</span>
              <input
                type="file"
                accept=".txt,.md,.tsv,.csv,.srt,.vtt,.pdf,.docx"
                onChange={(e) => {
                  attach(e.target.files[0]);
                  e.target.value = "";
                }}
              />
            </label>
          )}
          {busy ? (
            <button className="ai-stop" onClick={() => (stop.current = true)}>
              <Icon name="stop" size={13} /> Stop
            </button>
          ) : (
            <button className="ai-go" disabled={!ready} onClick={run}>
              {hasCards ? "Send" : "Generate"}
            </button>
          )}
          {onClose && !busy && (
            <button className="ai-close" aria-label="Close AI" title="Close" onClick={onClose}>
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
      </div>
      {notes && !busy && (
        <div className="ai-attached">
          <Icon name="file" size={15} />
          <span>{notes.name}</span>
          <small>{Math.round(notes.text.length / 1000) || "<1"}k characters</small>
          <button aria-label={"Remove " + notes.name} onClick={() => setNotes(null)}>
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
      {busy ? (
        <div className="ai-progress" role="status">
          <div className="row between">
            <span>
              {busy.stage === "plan"
                ? hasCards
                  ? "Reading your request…"
                  : "Planning the set…"
                : (busy.stage === "edit" ? "Editing cards · " : "Writing cards · ") +
                  busy.done +
                  " of " +
                  busy.total}
            </span>
            {counting && (
              <span className="muted">
                about {formatSeconds(estimateSeconds(busy.total - busy.done, PARALLEL))} left
              </span>
            )}
          </div>
          <div className={"ai-track" + (busy.stage === "plan" ? " pending" : "")}>
            <i style={busy.stage === "plan" ? undefined : { width: Math.max(4, share * 100) + "%" }} />
          </div>
        </div>
      ) : undo ? (
        <div className="ai-done" role="status">
          <Icon name="check" size={15} />
          <span>{undo.message}</span>
          <button
            className="ai-undo"
            onClick={() => {
              update((d) => ({ ...d, cards: undo.cards, termLang: undo.termLang, definitionLang: undo.definitionLang }));
              setUndo(null);
            }}
          >
            Undo
          </button>
        </div>
      ) : error ? (
        <p className="ai-error" role="alert">
          {error}
        </p>
      ) : !online ? (
        <p className="ai-error">The AI model is offline. Check the server in Settings → AI.</p>
      ) : (
        isNew &&
        !hasCards &&
        !ran &&
        !prompt.trim() &&
        !notes && (
          <div className="ai-examples">
            {examples.map((x) => (
              <button key={x} className="suggest-chip" onClick={() => setPrompt(x)}>
                {x}
              </button>
            ))}
          </div>
        )
      )}
    </section>
  );
}
