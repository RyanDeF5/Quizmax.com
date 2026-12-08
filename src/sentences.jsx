import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Icon, Popover, Switch } from "./ui.jsx";
import { languages } from "./core.js";
import { generate } from "./material.jsx";
import { aiStatus, marked } from "./ai.js";
import {
  estimateSeconds,
  finishJob,
  formatSeconds,
  recordSpeed,
  trackJob,
} from "./jobs.js";

// AI example sentences. A set opts in with set.sentences = { enabled,
// language, fresh }:
// - plain (default): one sentence in the set's own language, no translation;
// - language: an easy sentence in the term's language plus a translation;
// - fresh: new sentences every time Learn or Test opens.
// Saved per set under "sentences/<setId>" as
//   { items: { cardId: { term, definition, mode, sentence, translation, at } },
//     stash: { mode: { cardId: item } },   // the other mode's sentences
//     failed: { cardId: { at } } }          // recent failures, not retried yet
//
// Each sentence is written once. One writer per set serves the whole app, so
// moving between the set page, Learn and Test carries on with the same work
// instead of starting it again, and a card already being written is never
// sent twice. The writer reads the set and the saved sentences fresh for
// every request, so changing a setting mid-run can't leave sentences labelled
// for the wrong mode (which used to make every visit write them all again).
// Switching Language set back and forth reuses the earlier sentences, and a
// card the AI couldn't write waits before it is tried again on its own.
const label = (code) => languages.find(([c]) => c === code)?.[1];
const BATCH = 6,
  PARALLEL = 3,
  RETRY_AFTER = 20 * 60 * 1000,
  // "New sentences every session": ones written this recently still count,
  // so leaving Learn and coming straight back doesn't write them again.
  FRESH_GRACE = 20 * 60 * 1000;
const modeOf = (set) => (set?.sentences?.language ? "language" : "plain");
// The saved sentence for a card that still fits it, in the current mode.
export function sentenceFor(record, card, mode) {
  const fits = (s) =>
    s &&
    s.term === card.term &&
    s.definition === card.definition &&
    (s.mode || "language") === mode
      ? s
      : null;
  return (
    fits(record?.items?.[card.id]) || fits(record?.stash?.[mode]?.[card.id])
  );
}

const writers = new Map();
function writerFor(setId) {
  let w = writers.get(setId);
  if (!w) {
    w = {
      setId,
      jobId: "sentences:" + setId,
      queue: [],
      wanted: new Map(), // cardId → the mode it was queued for
      inflight: new Map(), // cardId → mode being written
      running: 0,
      total: 0,
      done: 0,
      started: false,
      leading: false,
      error: "",
      stoppedAt: 0,
      set: null,
      store: null,
      listeners: new Set(),
    };
    writers.set(setId, w);
  }
  return w;
}
const liveSet = (w) => w.store?.peek("sets", w.setId) || w.set;
const record = (w) => w.store?.peek("sentences", w.setId) || {};
const busy = (w) => w.queue.length > 0 || w.running > 0;

function report(w) {
  if (busy(w))
    trackJob(w.jobId, {
      label: "Writing example sentences",
      detail: liveSet(w)?.title,
      total: w.total,
      done: w.done,
      parallel: PARALLEL,
      cancel: () => stop(w),
    });
  else finishJob(w.jobId, { done: w.done, total: w.stoppedAt || w.total });
  w.listeners.forEach((f) => f());
}
// Stop what's waiting; requests already sent still finish and are kept.
function stop(w) {
  if (!w.queue.length) return;
  w.stoppedAt = w.total;
  w.total -= w.queue.length;
  w.queue.forEach((id) => w.wanted.delete(id));
  w.queue = [];
  report(w);
}
// Save new sentences into the latest record, never over a stale copy.
function save(w, made, missed) {
  const set = liveSet(w),
    keep = new Set((set?.cards || []).map((c) => c.id)),
    prior = record(w),
    items = { ...prior.items },
    stash = Object.fromEntries(
      Object.entries(prior.stash || {}).map(([m, v]) => [m, { ...v }]),
    ),
    failed = { ...prior.failed };
  for (const [id, item] of Object.entries(made)) {
    const old = items[id];
    if (old && (old.mode || "language") !== item.mode)
      stash[old.mode || "language"] = {
        ...stash[old.mode || "language"],
        [id]: old,
      };
    if (stash[item.mode]) delete stash[item.mode][id];
    items[id] = item;
    delete failed[id];
  }
  for (const id of missed) failed[id] = { at: Date.now() };
  const prune = (o) =>
    Object.fromEntries(Object.entries(o).filter(([id]) => keep.has(id)));
  w.store.change("sentences", w.setId, {
    items: prune(items),
    stash: Object.fromEntries(
      Object.entries(stash).map(([m, v]) => [m, prune(v)]),
    ),
    failed: prune(failed),
    at: Date.now(),
  });
}
async function request(w, ids) {
  const s = liveSet(w),
    mode = modeOf(s),
    saved = record(w),
    // A card queued for the other mode is dropped: the setting changed and
    // the new mode queues what it still needs by itself.
    cards = ids
      .filter((id) => (w.wanted.get(id) || mode) === mode)
      .map((id) => s?.cards.find((c) => c.id === id))
      .filter(Boolean),
    t0 = Date.now();
  ids.forEach((id) => w.wanted.delete(id));
  if (!cards.length || !s?.sentences?.enabled) return 0;
  cards.forEach((c) => w.inflight.set(c.id, mode));
  try {
    const payload = cards.map((c) => ({
      id: c.id,
      term: c.term,
      definition: c.definition,
      ...(saved.items?.[c.id]?.sentence
        ? { avoid: saved.items[c.id].sentence }
        : {}),
    }));
    const r = await generate(
      mode === "language" ? "sentencesLanguage" : "sentences",
      JSON.stringify(
        mode === "language"
          ? {
              setTitle: s.title,
              termLanguage:
                label(s.termLang) || "the language of the terms (detect it)",
              definitionLanguage: label(s.definitionLang) || "English",
              cards: payload,
            }
          : {
              setTitle: s.title,
              language: label(s.termLang) || "English",
              cards: payload,
            },
      ),
    );
    recordSpeed(cards.length, Date.now() - t0);
    const made = {};
    for (const x of (Array.isArray(r) ? r : r?.sentences) || []) {
      const card = cards.find((c) => c.id === x.id);
      if (card && x.sentence)
        made[card.id] = {
          term: card.term,
          definition: card.definition,
          mode,
          sentence: String(x.sentence),
          translation: mode === "language" ? String(x.translation || "") : "",
          at: Date.now(),
        };
    }
    const missed = cards.filter((c) => !made[c.id]).map((c) => c.id);
    save(w, made, missed);
    if (missed.length)
      w.error =
        "Some sentences couldn’t be written. Try “Write new sentences.”";
  } catch {
    save(
      w,
      {},
      cards.map((c) => c.id),
    );
    w.error = "Some sentences couldn’t be written. Try “Write new sentences.”";
  } finally {
    cards.forEach((c) => w.inflight.delete(c.id));
  }
  return cards.length;
}
// The first card goes out alone and the others wait for it, so the card on
// screen gets the AI's full attention; then batches run in parallel.
function pump(w) {
  while (w.queue.length && !w.leading) {
    if (w.started && w.running >= PARALLEL) break;
    const lead = !w.started;
    w.started = true;
    const ids = w.queue.splice(0, lead ? 1 : BATCH);
    w.running++;
    if (lead) w.leading = true;
    request(w, ids)
      .catch(() => 0)
      .then((sent) => {
        w.running--;
        if (lead) w.leading = false;
        // Cards dropped before sending (the mode changed) leave the count.
        w.done += sent;
        w.total -= ids.length - sent;
        report(w);
        pump(w);
      });
  }
  report(w);
}
// Queue cards that need a sentence. Cards queued or being written in this
// mode are skipped, and so are recent failures unless asked again (force).
async function enqueue(w, cards, force = false) {
  const mode = modeOf(liveSet(w)),
    failed = record(w).failed || {},
    now = Date.now();
  const ids = cards
    .map((c) => c.id)
    .filter(
      (id) =>
        w.inflight.get(id) !== mode &&
        (force || !failed[id] || now - failed[id].at > RETRY_AFTER),
    );
  // Already waiting: aim it at this mode instead of queueing it twice.
  ids
    .filter((id) => w.queue.includes(id))
    .forEach((id) => w.wanted.set(id, mode));
  if (!ids.some((id) => !w.queue.includes(id))) return report(w);
  if (!(await aiStatus()).chat) {
    w.error =
      "The AI model is offline, so sentences can’t be written right now.";
    return report(w);
  }
  w.error = "";
  if (!busy(w)) {
    w.total = 0;
    w.done = 0;
    w.stoppedAt = 0;
    w.started = false;
  }
  const fresh = ids.filter((id) => !w.queue.includes(id));
  fresh.forEach((id) => w.wanted.set(id, mode));
  w.queue.push(...fresh);
  w.total += fresh.length;
  // Let the study screen say which card comes first (prioritize) before
  // the first request goes out.
  setTimeout(() => pump(w), 0);
}

export function useSentences(set, { session = false } = {}) {
  const { get, peek, change } = useStudy(),
    cfg = set.sentences || {},
    mode = cfg.language ? "language" : "plain",
    saved = get("sentences", set.id),
    [, rerender] = useState(0),
    since = useRef(session && cfg.fresh ? Date.now() - FRESH_GRACE : 0),
    w = writerFor(set.id);
  w.set = set;
  w.store = { peek, change };
  const current = (c) => sentenceFor(saved, c, mode);
  const fresh = (c) => {
    const s = current(c);
    return s && (!since.current || (s.at || 0) >= since.current) ? s : null;
  };
  useEffect(() => {
    const f = () => rerender((n) => n + 1);
    w.listeners.add(f);
    return () => w.listeners.delete(f);
  }, [w]);
  const signature = set.cards
    .map((c) => c.id + c.term + c.definition)
    .join("|");
  useEffect(() => {
    if (!cfg.enabled) {
      if (w.queue.length) stop(w);
      return;
    }
    // Read the newest saved sentences, not this render's copy.
    const latest = peek("sentences", set.id);
    enqueue(
      w,
      set.cards.filter((c) => {
        const s = sentenceFor(latest, c, mode);
        return !(s && (!since.current || (s.at || 0) >= since.current));
      }),
    );
  }, [set.id, cfg.enabled, cfg.fresh, mode, signature]);

  function update(patch) {
    // Turning fresh on during a session starts fresh from now.
    if (patch.fresh && session) since.current = Date.now();
    change("sets", set.id, { ...set, sentences: { ...cfg, ...patch } });
  }
  const working = busy(w);
  return {
    enabled: !!cfg.enabled,
    language: !!cfg.language,
    fresh: !!cfg.fresh,
    busy: working,
    error: w.error,
    progress: { done: w.done, total: w.total },
    ready: set.cards.filter((c) => fresh(c)).length,
    count: set.cards.length,
    of: (c) => (cfg.enabled ? fresh(c) : null),
    pending: (c) =>
      !!cfg.enabled &&
      !fresh(c) &&
      (w.queue.includes(c.id) || w.inflight.has(c.id)),
    prioritize: (ids) => {
      const wanted = ids.filter((id) => w.queue.includes(id));
      if (wanted.length)
        w.queue = [...wanted, ...w.queue.filter((id) => !wanted.includes(id))];
    },
    // "Write new sentences": the one way to replace sentences that exist.
    regenerate: () => {
      if (working) return;
      if (session) since.current = Date.now();
      enqueue(w, set.cards, true);
    },
    update,
  };
}

// Progress ring for the trigger while sentences are being written.
function Ring({ value }) {
  const r = 7,
    c = 2 * Math.PI * r;
  return (
    <svg
      className="ai-ring"
      viewBox="0 0 18 18"
      width="18"
      height="18"
      aria-hidden="true"
    >
      <circle cx="9" cy="9" r={r} className="ai-ring-bg" />
      <circle
        cx="9"
        cy="9"
        r={r}
        className="ai-ring-fg"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.min(1, value))}
      />
    </svg>
  );
}

// The example-sentence control on the set page and in Learn/Test: a button
// that opens a panel of switches, with live progress and time estimates.
export function SentenceMenu({ sentences: s, compact = false, align = "end" }) {
  const share = s.progress.total ? s.progress.done / s.progress.total : 0,
    left = Math.max(0, s.progress.total - s.progress.done);
  return (
    <Popover
      label="Example sentences"
      className="ai-panel"
      align={align}
      trigger={
        <button
          className={
            "ai-trigger" + (s.enabled ? " on" : "") + (s.busy ? " busy" : "")
          }
        >
          <span className="ai-badge">
            <Icon name="spark" size={14} />
          </span>
          {!compact && (
            <span className="ai-trigger-label">Example sentences</span>
          )}
          {s.busy ? (
            <span className="ai-trigger-progress">
              <Ring value={share} />
              {!compact && (
                <small>
                  {s.progress.done}/{s.progress.total}
                </small>
              )}
            </span>
          ) : (
            <Icon name="down" size={15} className="ai-caret" />
          )}
        </button>
      }
    >
      <header className="ai-panel-head">
        <span className="ai-badge lg">
          <Icon name="spark" size={18} />
        </span>
        <div>
          <strong>Example sentences</strong>
          <p>AI writes a sentence for each card so it sticks in context.</p>
        </div>
      </header>
      <div className="ai-options">
        <div className="ai-opt">
          <span>
            <strong>Show sentences</strong>
            <small>One example on every card, from flashcards to tests.</small>
          </span>
          <Switch
            label="Show sentences"
            checked={s.enabled}
            onChange={(v) => s.update({ enabled: v })}
          />
        </div>
        <div className={"ai-opt" + (s.enabled ? "" : " off")}>
          <span>
            <strong>Language set</strong>
            <small>
              Write it in the term’s language, with a translation underneath.
            </small>
            {s.nudge && s.enabled && (
              <small className="ai-nudge">{s.nudge}</small>
            )}
          </span>
          <Switch
            label="Language set"
            disabled={!s.enabled}
            checked={s.language}
            onChange={(v) => s.update({ language: v })}
          />
        </div>
        <div className={"ai-opt" + (s.enabled ? "" : " off")}>
          <span>
            <strong>New sentences every session</strong>
            <small>
              Fresh ones each time you open Learn or Test. The first card is
              ready right away.
            </small>
          </span>
          <Switch
            label="New sentences every session"
            disabled={!s.enabled}
            checked={s.fresh}
            onChange={(v) => s.update({ fresh: v })}
          />
        </div>
      </div>
      <footer className="ai-panel-foot">
        {s.busy ? (
          <div className="ai-progress" role="status">
            <div className="row between">
              <span>
                Writing sentences · {s.progress.done} of {s.progress.total}
              </span>
              <span className="muted">
                about {formatSeconds(estimateSeconds(left, PARALLEL))} left
              </span>
            </div>
            <div className="ai-track">
              <i style={{ width: Math.max(4, share * 100) + "%" }} />
            </div>
          </div>
        ) : s.error ? (
          <p className="ai-error">{s.error}</p>
        ) : s.enabled && !s.regenerate ? (
          <span className="muted">
            {s.offline
              ? "The AI model is offline. Sentences are written once it’s back."
              : "Sentences are written when you open this set."}
          </span>
        ) : s.enabled ? (
          <div className="row between">
            <span className="ai-ready">
              <Icon name="success" size={16} /> {s.ready} of {s.count} ready
            </span>
            <button className="ai-link" onClick={s.regenerate}>
              <Icon name="reset" size={15} /> Write new sentences
            </button>
          </div>
        ) : (
          <span className="muted">
            Takes about {formatSeconds(estimateSeconds(s.count, PARALLEL))} for{" "}
            {s.count} cards on your AI server.
          </span>
        )}
      </footer>
    </Popover>
  );
}

// A sentence with the term (or its translation) highlighted.
// With blank, the term becomes a gap so the sentence works as a hint.
export function Context({ text, className = "", blank = false }) {
  if (!text) return null;
  return (
    <span className={"ctx " + className}>
      {marked(text).map((p, i) =>
        p.mark ? (
          blank ? (
            <span key={i} className="ctx-blank" aria-label="blank">
              {"\u00a0".repeat(Math.min(14, Math.max(6, p.text.length)))}
            </span>
          ) : (
            <mark key={i}>{p.text}</mark>
          )
        ) : (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        ),
      )}
    </span>
  );
}

// Placeholder while a card's sentence is on its way.
export function SentenceSkeleton({ className = "" }) {
  return (
    <span
      className={"ctx-skeleton " + className}
      role="status"
      aria-label="Writing an example sentence"
    >
      <i />
      <i />
    </span>
  );
}
