import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Button, CardNote, Icon, Menu, Modal, Tool } from "./ui.jsx";
import { generate } from "./material.jsx";
import { answerParts, go, grade, makeQuestion, shuffle, sideLanguage, speak, stopSpeaking } from "./core.js";
import { confetti, sound } from "./fx.js";
import { aiStatus, embed, plain, similarFirst } from "./ai.js";
import { Context, SentenceMenu, SentenceSkeleton, useSentences } from "./sentences.jsx";
import { pref, setPref } from "./prefs.js";
import { StatusPill } from "./status.jsx";
const praise = [
  "Nice work!",
  "You’re on a roll!",
  "Nailed it!",
  "Awesome!",
  "Perfect!",
  "Way to go!",
];
const encourage = [
  "No sweat, you’re still learning!",
  "Almost! Let’s review it.",
  "Keep going, you’ve got this.",
];
const types = ["Multiple choice", "Written", "True / false", "Matching"];
// Orders the rest of a Learn round so a term is never asked twice in a row
// when anything else is left, and so a first-time question (level 0, which
// earns a follow-up when answered right) is not left last with nothing to
// put between it and that follow-up.
export function arrange(rest, prevId) {
  const repeats = (list) => list.filter((q, i) => q.card.id === (i ? list[i - 1].card.id : prevId)).length;
  const pool = [...rest],
    out = [];
  let prev = prevId;
  while (pool.length) {
    let i = pool.findIndex((q) => q.card.id !== prev);
    if (i < 0) i = 0;
    out.push(pool.splice(i, 1)[0]);
    prev = out.at(-1).card.id;
  }
  const last = out.at(-1);
  if (last?.level === 0 && !out.slice(0, -1).some((q) => q.level === 0))
    for (let j = out.length - 2; j >= 0; j--) {
      const moved = [...out.slice(0, j), ...out.slice(j + 1), out[j]];
      if (out[j].card.id !== last.card.id && repeats(moved) <= repeats(out)) return moved;
    }
  return out;
}
const defaults = {
  type: "Adaptive",
  reverse: false,
  stars: false,
  flex: true,
  smart: true,
  shuffle: false,
  sound: true,
  goal: "All terms",
  count: 20,
  minutes: 0,
  types,
};
export default function Practice({ set, mode }) {
  const { get, change, log, recordAnswer, notify } = useStudy(),
    isTest = mode === "test",
    prefKey = set.id + ":" + mode;
  const [opts, settings] = useState(() => ({
      ...defaults,
      flex: pref("flexible"),
      count: Math.min(set.cards.length, 20),
      ...get("settings", prefKey),
      // Sound effects and smart grading are app-wide (Settings → Study).
      sound: pref("sound"),
      smart: pref("smartGrading"),
    })),
    [options, showOptions] = useState(isTest),
    [queue, setQueue] = useState([]),
    [pos, setPos] = useState(0),
    [feedback, answered] = useState(null),
    [input, write] = useState(""),
    [answers, setAnswers] = useState({}),
    [done, finish] = useState(false),
    [checkpoint, setCheckpoint] = useState(false),
    [learnComplete, setLearnComplete] = useState(false),
    [roundNumber, setRoundNumber] = useState(1),
    [roundIds, setRoundIds] = useState([]),
    [pendingIds, setPendingIds] = useState([]),
    [stats, setStats] = useState({ correct: 0, total: 0 }),
    [deadline, endAt] = useState(0),
    [left, setLeft] = useState(0),
    [error, setError] = useState(""),
    [streak, setStreak] = useState(0),
    [readAloud, setReadAloud] = useState(() => !!pref("learnReadAloud"));
  const guard = useRef(false),
    answersRef = useRef(answers),
    current = queue[pos];
  answersRef.current = answers;
  const [checking, setChecking] = useState(false),
    [semantic, setSemantic] = useState([]),
    [rejected, setRejected] = useState([]),
    [explained, setExplained] = useState({}),
    [ai, setAi] = useState({ chat: false, embed: false }),
    sentences = useSentences(set, { session: true }),
    mountedAt = useRef(Date.now());
  const activeOptions = useRef(opts);
  // Look-alike wrong answers from embeddings, unless turned off in Settings.
  const rank = pref("smartChoices") ? similarFirst : undefined;
  // Embeddings make multiple-choice options look-alikes of the right answer.
  // If they arrive while nothing has been answered, rebuild the waiting
  // questions with the harder options.
  useEffect(() => {
    aiStatus().then(setAi);
    if (!rank) return;
    embed(set.cards.flatMap((c) => [c.term, c.definition])).then((vectors) => {
      if (!vectors.some(Boolean) || Date.now() - mountedAt.current > 2500) return;
      setQueue((items) =>
        guard.current || Object.keys(answersRef.current).length
          ? items
          : items.map((q) =>
              q.type === "Multiple choice"
                ? { ...makeQuestion(q.card, set.cards, q.type, q.reverse, rank), level: q.level }
                : q,
            ),
      );
    });
  }, []);
  async function explain(key, q, submitted) {
    setExplained((e) => ({ ...e, [key]: { busy: true } }));
    try {
      const r = await generate(
        "explain",
        JSON.stringify({ question: q.prompt, expected: q.correct, submitted: submitted || "", set: set.title }),
      );
      if (!r?.explanation) throw Error();
      setExplained((e) => ({ ...e, [key]: { text: r.explanation } }));
    } catch {
      setExplained((e) => ({ ...e, [key]: { text: "The AI model couldn’t explain this one right now. Try again in a moment.", failed: true } }));
    }
  }
  // Which example-sentence line a question may show without giving the
  // answer away. Beside a term prompt: the sentence. Beside a definition
  // prompt: the translation (language sets) or the sentence with the term
  // blanked out. The full sentence appears after answering.
  const contextFor = (q) => {
    if (q.type === "Spell") return null;
    const s = sentences.of(q.card);
    if (!s) return sentences.pending(q.card) ? { pending: true } : null;
    if (q.reverse) return { before: s.sentence };
    return s.translation ? { before: s.translation } : { before: s.sentence, blank: true };
  };
  // Write the sentences for the next cards first.
  useEffect(() => {
    sentences.prioritize(queue.slice(pos, pos + 8).map((q) => q.card.id));
  }, [pos, queue]);
  const signature = JSON.stringify(
    set.cards.map((c) => [c.id, c.term, c.definition]),
  );
  const title = isTest ? "Test" : "Learn";
  const masteredCount = set.cards.filter((card) => masteryOf(card) === 2).length;
  const roundCards = roundIds
    .map((id) => set.cards.find((card) => card.id === id))
    .filter(Boolean);
  function masteryOf(card) {
    return get("progress", set.id + ":" + card.id)?.masteryLevel || 0;
  }
  function startLearn(config = opts) {
    let pool = [...set.cards];
    if (!config.types?.some((type) => ["Multiple choice", "Written"].includes(type))) {
      setError("Choose at least one question type.");
      showOptions(true);
      return;
    }
    const eligible = pool.filter((card) => masteryOf(card) < 2);
    if (!eligible.length) {
      if (pool.length && pool.every((card) => masteryOf(card) === 2)) {
        setLearnComplete(true);
        finish(true);
        setCheckpoint(false);
        return;
      }
      setError("No terms are ready to study with those settings. Check the question types.");
      showOptions(true);
      return;
    }
    if (config.shuffle) pool = shuffle(eligible);
    else pool = eligible;
    const ids = pool.slice(0, 7).map((card) => card.id);
    const qs = pool.slice(0, 7).map((card) => ({
      ...makeQuestion(card, set.cards, questionType(masteryOf(card), config), config.reverse, rank),
      level: masteryOf(card),
    }));
    const mastered = set.cards.filter((card) => masteryOf(card) === 2).length;
    setError("");
    activeOptions.current = config;
    change("settings", prefKey, config);
    savePrefs(config);
    setQueue(qs);
    setPos(0);
    setRoundIds(ids);
    setPendingIds(ids);
    setRoundNumber(Math.floor(mastered / 7) + 1);
    setStats({ correct: 0, total: 0 });
    setAnswers({});
    setCheckpoint(false);
    setLearnComplete(false);
    finish(false);
    answered(null);
    write("");
    showOptions(false);
    guard.current = false;
  }
  // When only the term just asked is left, review another term from this
  // round in between so the same term never comes twice in a row.
  function withSpacer(rest, prevId) {
    if (!rest.length || rest.some((q) => q.card.id !== prevId)) return rest;
    const others = roundIds
      .filter((cardId) => cardId !== prevId)
      .map((cardId) => set.cards.find((card) => card.id === cardId))
      .filter(Boolean);
    if (!others.length) return rest;
    const card = others[Math.floor(Math.random() * others.length)];
    return [
      { ...makeQuestion(card, set.cards, questionType(masteryOf(card)), opts.reverse, rank), level: masteryOf(card) },
      ...rest,
    ];
  }
  function savePrefs(config) {
    if (config.sound !== pref("sound")) setPref("sound", !!config.sound);
    if (!!config.smart !== pref("smartGrading")) setPref("smartGrading", !!config.smart);
  }
  function questionType(level, config = activeOptions.current) {
    const enabled = config.types || types;
    if (level === 0) return enabled.includes("Multiple choice") ? "Multiple choice" : "Written";
    return enabled.includes("Written") ? "Written" : "Multiple choice";
  }
  function start(config = opts) {
    if (!isTest) return startLearn(config);
    let pool = set.cards.filter(
      (c) => !config.stars || get("stars", set.id + ":" + c.id),
    );
    if (config.goal === "Still learning")
      pool = pool.filter(
        (c) => (get("progress", set.id + ":" + c.id)?.streak || 0) < 2,
      );
    if (!pool.length) {
      setError(
        "No terms match those settings. Choose all terms or star a card first.",
      );
      showOptions(true);
      return;
    }
    setError("");
    activeOptions.current = config;
    setSemantic([]);
    setRejected([]);
    change("settings", prefKey, config);
    savePrefs(config);
    if (config.shuffle || isTest) pool = shuffle(pool);
    if (config.goal === "Quick review") pool = pool.slice(0, 5);
    if (isTest) {
      if (!config.types.length) {
        setError("Choose at least one question type.");
        return;
      }
      pool = pool.slice(0, Math.max(1, Number(config.count) || 1));
    }
    const qs = pool.map((c, i) =>
      makeQuestion(
        c,
        set.cards,
        isTest
          ? config.types[i % config.types.length]
          : config.type === "Adaptive"
            ? (get("progress", set.id + ":" + c.id)?.streak || 0) > 0
              ? "Written"
              : "Multiple choice"
            : config.type,
        config.reverse,
        rank,
      ),
    );
    if (isTest) {
      const matching = qs.filter((q) => q.type === "Matching"),
        bank = shuffle([...new Set(matching.map((q) => q.correct))]);
      matching.forEach((q) => (q.bank = bank.length > 1 ? bank : q.choices));
    }
    setQueue(qs);
    setPos(0);
    setStats({ correct: 0, total: 0 });
    answered(null);
    write("");
    setAnswers({});
    finish(false);
    showOptions(false);
    guard.current = false;
    const until =
      isTest && config.minutes > 0 ? Date.now() + config.minutes * 60000 : 0;
    endAt(until);
    setLeft(until ? Math.ceil((until - Date.now()) / 1000) : 0);
  }
  useEffect(() => {
    if (isTest) return;
    const saved = get("sessions", prefKey);
    if (
      saved &&
      saved.signature === signature &&
      JSON.stringify(saved.options) === JSON.stringify(opts) &&
      Array.isArray(saved.roundIds) &&
      Array.isArray(saved.pendingIds)
    ) {
      setQueue(saved.queue);
      setPos(saved.pos);
      setRoundIds(saved.roundIds);
      setPendingIds(saved.pendingIds);
      setRoundNumber(saved.roundNumber || 1);
      setCheckpoint(!!saved.checkpoint);
      setLearnComplete(!!saved.learnComplete);
      setStats(saved.stats);
      answered(saved.feedback);
      guard.current = !!saved.feedback;
    } else start();
  }, []);
  useEffect(() => {
    if (isTest || !queue.length) return;
    change(
      "sessions",
      prefKey,
      done
        ? null
        : {
            signature,
            queue,
            pos,
            roundIds,
            pendingIds,
            roundNumber,
            checkpoint,
            learnComplete,
            stats,
            feedback,
            options: activeOptions.current,
          },
    );
  }, [queue, pos, roundIds, pendingIds, roundNumber, checkpoint, learnComplete, stats, feedback, done]);
  async function conceptGrades(entries) {
    if (!activeOptions.current.smart || !entries.length) return [];
    try {
      const r = await generate("grade", JSON.stringify(entries));
      return Array.isArray(r?.accepted)
        ? r.accepted.filter((i) => entries.some((e) => e.index === i))
        : [];
    } catch {
      return [];
    }
  }

  // The set's Comma answers option: each comma-separated part of a typed
  // answer counts on its own (Create page → Comma answers).
  const splits = (q) => !!set.commaAnswers && ["Written", "Spell"].includes(q.type);
  function check(q, v) {
    if (q.type === "True / false") return v === String(q.truth);
    return q.accepted.some((a) =>
      grade(
        v ?? "",
        a,
        activeOptions.current.flex && ["Written", "Spell"].includes(q.type),
        splits(q),
      ),
    );
  }
  // How a typed answer matched: "exact", "part" (one of the comma-separated
  // answers), "flexible" (accents, punctuation or a leading article
  // forgiven) or false. Smart grading adds "meaning".
  function matchKind(q, v) {
    if (q.type === "True / false") return v === String(q.truth) ? "exact" : false;
    if (q.accepted.some((a) => grade(v ?? "", a))) return "exact";
    if (splits(q) && q.accepted.some((a) => grade(v ?? "", a, false, true))) return "part";
    return check(q, v) ? "flexible" : false;
  }
  // What a forgiven answer was corrected to. With comma answers, only the
  // parts that were typed, not the whole list.
  function correctedTo(q, v) {
    if (!splits(q)) return q.correct;
    const parts = answerParts(q.correct),
      hits = answerParts(v).map((t) => parts.find((p) => grade(t, p, true)));
    return hits.length && hits.every(Boolean) ? [...new Set(hits)].join(", ") : q.correct;
  }
  // The learner says an answer we accepted was really wrong: take back the
  // credit recorded for it.
  function takeBack(cardId, extra = {}) {
    const key = set.id + ":" + cardId,
      prior = get("progress", key) || {};
    change("progress", key, { ...prior, correct: Math.max(0, (prior.correct || 0) - 1), streak: 0, ...extra });
  }
  async function choose(v) {
    if (guard.current || feedback || !current) return;
    guard.current = true;
    let how = matchKind(current, v);
    if (
      !how &&
      current.type === "Written" &&
      v.trim() &&
      activeOptions.current.smart
    ) {
      setChecking(true);
      const ok = (
        await conceptGrades([
          {
            index: 0,
            prompt: current.prompt,
            expected: current.accepted,
            submitted: v,
          },
        ])
      ).includes(0);
      if (ok) how = "meaning";
      setChecking(false);
    }
    const right = !!how;
    const cue = activeOptions.current.sound !== false;
    if (right) {
      const n = streak + 1;
      setStreak(n);
      if (cue) sound(n >= 3 && n % 3 === 0 ? "streak" : "correct");
    } else {
      setStreak(0);
      if (cue) sound("incorrect");
    }
    const levelBefore = masteryOf(current.card);
    const nextMastery = right ? Math.min(2, levelBefore + 1) : 0;
    recordAnswer(set.id, current.card.id, right, { masteryLevel: nextMastery });
    answered({ v, right, how });
    setStats((s) => ({
      correct: s.correct + Number(right),
      total: s.total + 1,
    }));
    if (right && nextMastery === 2) {
      setPendingIds((ids) => ids.filter((id) => id !== current.card.id));
    }
    // A follow-up (right) or a retry (wrong) goes a few questions later.
    const again =
      right && nextMastery < 2
        ? { ...makeQuestion(current.card, set.cards, questionType(nextMastery), opts.reverse, rank), level: nextMastery }
        : !right
          ? { ...makeQuestion(current.card, set.cards, questionType(0), opts.reverse, rank), level: 0 }
          : null;
    if (!right) setPendingIds((ids) => (ids.includes(current.card.id) ? ids : [...ids, current.card.id]));
    if (again)
      setQueue((items) => {
        const at = Math.min(pos + 3, items.length),
          next = [...items.slice(0, at), again, ...items.slice(at)];
        return [...next.slice(0, pos + 1), ...withSpacer(arrange(next.slice(pos + 1), current.card.id), current.card.id)];
      });
  }
  function next() {
    if (!feedback) return;
    setExplained({});
    if (pendingIds.length === 0) {
      setCheckpoint(true);
      answered(null);
      return;
    }
    if (pos + 1 >= queue.length) {
      const remaining = roundIds
        .filter((id) => pendingIds.includes(id))
        .map((id) => set.cards.find((card) => card.id === id))
        .filter(Boolean);
      setQueue(
        withSpacer(
          arrange(
            remaining.map((card) => ({
              ...makeQuestion(card, set.cards, questionType(masteryOf(card)), opts.reverse, rank),
              level: masteryOf(card),
            })),
            current?.card.id,
          ),
          current?.card.id,
        ),
      );
      setPos(0);
      answered(null);
      write("");
      guard.current = false;
    } else {
      setPos(pos + 1);
      answered(null);
      write("");
      guard.current = false;
    }
  }
  function overrideAnswer() {
    if (!current || !feedback || feedback.right) return;
    const prior = get("progress", set.id + ":" + current.card.id) || {};
    change("progress", set.id + ":" + current.card.id, {
      ...prior,
      masteryLevel: 2,
    });
    setPendingIds((ids) => ids.filter((id) => id !== current.card.id));
    setQueue((items) => items.filter((item, index) => index <= pos || item.card.id !== current.card.id));
    setStats((s) => ({ ...s, correct: s.correct + 1 }));
    answered({ ...feedback, right: true, overridden: true });
  }
  function rejectAnswer() {
    if (!current || !feedback?.right || feedback.overridden) return;
    takeBack(current.card.id, { masteryLevel: 0 });
    setStreak(0);
    setStats((s) => ({ ...s, correct: Math.max(0, s.correct - 1) }));
    setPendingIds((ids) => (ids.includes(current.card.id) ? ids : [...ids, current.card.id]));
    // Swap the follow-up we scheduled for a right answer for a retry.
    const retry = { ...makeQuestion(current.card, set.cards, questionType(0), opts.reverse, rank), level: 0 };
    setQueue((items) => {
      const rest = items.slice(pos + 1).filter((q) => q.card.id !== current.card.id),
        at = Math.min(2, rest.length),
        next = [...rest.slice(0, at), retry, ...rest.slice(at)];
      return [...items.slice(0, pos + 1), ...withSpacer(arrange(next, current.card.id), current.card.id)];
    });
    answered({ ...feedback, right: false, rejected: true });
  }
  function continueRound() {
    if (masteredCount >= set.cards.length) {
      setCheckpoint(false);
      setLearnComplete(true);
      finish(true);
      log(set.id, "Learn", set.cards.length + " terms mastered");
      return;
    }
    startLearn(activeOptions.current);
  }
  function resetMastery() {
    set.cards.forEach((card) => {
      const key = set.id + ":" + card.id;
      const progress = get("progress", key);
      if (progress) change("progress", key, { ...progress, masteryLevel: 0 });
    });
    startLearn(activeOptions.current);
  }
  async function submit() {
    if (done || guard.current || !queue.length) return;
    guard.current = true;
    setChecking(true);
    const accepted = await conceptGrades(
      queue.flatMap((q, i) =>
        q.type === "Written" && answers[i]?.trim() && !check(q, answers[i])
          ? [
              {
                index: i,
                prompt: q.prompt,
                expected: q.accepted,
                submitted: answers[i],
              },
            ]
          : [],
      ),
    );
    setSemantic(accepted);
    setChecking(false);
    let correct = 0;
    for (let i = 0; i < queue.length; i++) {
      const ok = accepted.includes(i) || check(queue[i], answers[i]);
      if (ok) correct++;
      recordAnswer(set.id, queue[i].card.id, ok);
    }
    setStats({ correct, total: queue.length });
    finish(true);
    endAt(0);
    log(set.id, "Test", correct + " / " + queue.length + " correct");
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    if (isTest || !(checkpoint || (done && learnComplete))) return;
    if (activeOptions.current.sound !== false) sound("complete");
    confetti({ count: done ? 220 : 120 });
  }, [checkpoint, done, learnComplete]);
  useEffect(() => {
    if (!deadline || done) return;
    const tick = () => {
      const n = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(n);
      if (n === 0) submit();
    };
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [deadline, done, answers, queue]);
  useEffect(() => {
    if (!current || isTest || options || done) return;
    if (current.type === "Spell")
      speak(current.correct, {
        lang: sideLanguage(set, current.reverse ? "definition" : "term", current.correct),
      });
  }, [pos, current?.card.id, options, done]);
  useEffect(() => {
    if (!feedback?.right || isTest || options || done || checkpoint) return;
    // An autocorrected answer waits, so the note can be read and disputed.
    if (["flexible", "meaning"].includes(feedback.how) && !feedback.overridden) return;
    // Notes and the other accepted answers stay up long enough to read.
    const extra =
      (current?.card.notes || "") + " " + (feedback.how === "part" ? otherParts(current, feedback.v).join(" ") : "");
    const words = extra.trim() ? extra.trim().split(/\s+/).length : 0;
    const timer = setTimeout(next, 1200 + (words ? Math.min(5000, 1000 + words * 220) : 0));
    return () => clearTimeout(timer);
  }, [feedback, isTest, options, done, checkpoint, pos, pendingIds, queue]);
  useEffect(() => {
    function key(e) {
      if (
        options ||
        done ||
        isTest ||
        !current ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.repeat
      )
        return;
      if (e.target.closest("input, textarea, select")) return;
      if (e.target.closest("button") && (e.key === "Enter" || e.key === " ")) return;
      if (checkpoint && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        continueRound();
        return;
      }
      if (feedback && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        next();
      } else if (
        !feedback &&
        current.type === "Multiple choice" &&
        /^[1-4]$/.test(e.key) &&
        current.choices[+e.key - 1]
      ) {
        e.preventDefault();
        choose(current.choices[+e.key - 1]);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  // "Read aloud": each new question's prompt is spoken as it appears.
  function toggleReadAloud(on) {
    setReadAloud(on);
    setPref("learnReadAloud", on);
    if (!on) stopSpeaking();
  }
  useEffect(() => () => stopSpeaking(), []);
  const shownKey = current ? pos + ":" + current.card.id + ":" + current.type : "";
  useEffect(() => {
    if (!readAloud || isTest || !current || options || checkpoint || done) return;
    const t = setTimeout(() => audio(current), 200);
    return () => clearTimeout(t);
  }, [readAloud, shownKey, options, checkpoint, done]);
  function setOpt(k, v) {
    settings((o) => ({ ...o, [k]: v }));
  }
  function audio(q) {
    if (q.card.audio && !q.reverse && q.type === "Spell")
      new Audio(q.card.audio)
        .play()
        .catch(() => notify("Audio playback failed."));
    else {
      const spell = q.type === "Spell",
        side = (spell ? !q.reverse : q.reverse) ? "term" : "definition",
        text = spell ? q.correct : q.prompt;
      if (!speak(text, { lang: sideLanguage(set, side, text) }))
        notify("Speech is unavailable in this browser.");
    }
  }
  return (
    <div className="practice">
      <header className={"practice-head " + (isTest ? "test-mode-head" : "")}>
        <Menu
          label="Switch study mode"
          align="start"
          trigger={
            <button className="btn mode-switch" aria-label={"Study mode: " + title}>
              <Icon name={isTest ? "test" : "target"} />
              <span className="mode-name">{title}</span>
              <Icon name="down" size={15} />
            </button>
          }
          items={[
            ["set", "cards", "Flashcards"],
            ["learn", "target", "Learn"],
            ["test", "test", "Test"],
            ["match", "games", "Match"],
            ["blocks", "grid", "Blocks"],
          ].map(([p, icon, label]) => ({
            label,
            icon,
            disabled: p === mode,
            onClick: () => go("/" + p + "/" + set.id),
          }))}
        />
        {!isTest && (
          <div className="learn-head-progress" aria-label={`${masteredCount} of ${set.cards.length} terms mastered`}>
            <div className="learn-head-labels">
              <span>Set mastery</span>
              <b>{masteredCount} / {set.cards.length}</b>
            </div>
            <div className="mastery-track">
              <i style={{ width: `${(masteredCount / set.cards.length) * 100}%` }} />
            </div>
          </div>
        )}
        <div className="row">
          <StatusPill />
          <SentenceMenu sentences={sentences} compact />
          {!isTest && streak >= 2 && (
            <span className="streak-pill" key={streak} aria-live="polite">
              <Icon name="flame" size={16} /> {streak} in a row
            </span>
          )}
          {!isTest && (
            <Tool
              icon="volume"
              label={readAloud ? "Stop reading aloud" : "Read each question aloud"}
              aria-pressed={readAloud}
              onClick={() => toggleReadAloud(!readAloud)}
            />
          )}
          <Tool
            icon="settings"
            label="Study options"
            onClick={() => showOptions(true)}
          />
          <Tool
            icon="close"
            label="Return to set"
            onClick={() => go("/set/" + set.id)}
          />
        </div>
      </header>
      <main className="practice-body">
        {done && !isTest ? (
          <section className="learn-finish panel">
            <MasteryRing value={masteredCount} total={set.cards.length} />
            <p className="eyebrow">Set complete</p>
            <h1>You’ve mastered this set.</h1>
            <p className="finish-summary">{masteredCount} of {set.cards.length} terms mastered. Nice work.</p>
            <div className="mastery-track finish-track">
              <i style={{ width: `${(masteredCount / set.cards.length) * 100}%` }} />
            </div>
            <div className="row wrap">
              <Button kind="primary" onClick={resetMastery}>Study again</Button>
              <Button onClick={() => go("/set/" + set.id)}>Return to set</Button>
            </div>
          </section>
        ) : done ? (
          <section className="panel results">
            <span className="section-symbol">
              <Icon name="success" />
            </span>
            <h1>{isTest ? "Your test results" : "Study session complete"}</h1>
            <div className="score">
              {Math.round((stats.correct / Math.max(stats.total, 1)) * 100)}%
            </div>
            <p>
              {stats.correct} correct out of {stats.total}{" "}
              {isTest ? "questions" : "attempts"}
            </p>
            <div className="row wrap">
              <Button kind="primary" onClick={() => start()}>
                Study again
              </Button>
              <Button onClick={() => go("/set/" + set.id)}>
                Return to set
              </Button>
              {isTest && <Button onClick={() => print()}>Print results</Button>}
            </div>
            {isTest &&
              queue.map((q, i) => {
                const how = matchKind(q, answers[i]) || (semantic.includes(i) ? "meaning" : false),
                  passed = !!how && !rejected.includes(i);
                return (
                <div
                  className={"result-row " + (passed ? "good" : "bad")}
                  key={i}
                >
                  <Icon name={passed ? "check" : "close"} />
                  <div>
                    <b>{q.prompt}</b>
                    {q.type === "True / false" && <p>{q.displayed}</p>}
                    <p>Your answer · {answers[i] || "Unanswered"}</p>
                    {passed && how === "part" && <OtherAnswers parts={otherParts(q, answers[i])} />}
                    {passed && ["flexible", "meaning"].includes(how) && (
                      <AutocorrectNote
                        how={how}
                        typed={answers[i]}
                        answer={correctedTo(q, answers[i])}
                        onReject={() => {
                          setRejected((r) => [...r, i]);
                          setStats((st) => ({ ...st, correct: Math.max(0, st.correct - 1) }));
                          takeBack(q.card.id);
                        }}
                      />
                    )}
                    {rejected.includes(i) && <p className="muted">Marked wrong by you. Thanks for being honest.</p>}
                    {!passed && (
                      <>
                        <p>
                          Correct answer ·{" "}
                          {q.type === "True / false"
                            ? String(q.truth)
                            : q.correct}
                        </p>
                        {ai.chat && pref("explain") && q.type !== "True / false" && (
                          <Explanation
                            state={explained["test:" + i]}
                            onAsk={() => explain("test:" + i, q, answers[i])}
                          />
                        )}
                      </>
                    )}
                    {q.card.notes && <CardNote text={q.card.notes} />}
                  </div>
                </div>
                );
              })}
          </section>
        ) : isTest ? (
          <>
            <div className="row between wrap">
              <div>
                <p className="eyebrow">Practice test</p>
                <h1>{set.title}</h1>
              </div>
              {deadline > 0 && (
                <b>
                  {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}{" "}
                  left
                </b>
              )}
              <Button onClick={() => print()}>Print test</Button>
            </div>
            {queue.map((q, i) => (
              <section key={i} className="test-question panel">
                <p className="eyebrow">
                  {i + 1} of {queue.length} · {q.type}
                </p>
                <h3>{q.prompt}</h3>
                {contextFor(q) && (
                  <p className="question-ctx">
                    <Icon name="spark" size={15} />
                    {contextFor(q).pending ? (
                      <SentenceSkeleton />
                    ) : (
                      <Context text={contextFor(q).before} blank={contextFor(q).blank} />
                    )}
                  </p>
                )}
                {q.image && (
                  <img className="study-image" src={q.image} alt="Question" />
                )}
                {q.type === "True / false" && <p>{q.displayed}</p>}
                {q.type === "Written" ? (
                  <input
                    aria-label={"Answer " + (i + 1)}
                    value={answers[i] || ""}
                    onChange={(e) =>
                      setAnswers({ ...answers, [i]: e.target.value })
                    }
                    placeholder="Your answer"
                  />
                ) : q.type === "Matching" ? (
                  <MatchBank
                    label={"Match for " + q.prompt}
                    bank={q.bank}
                    value={answers[i] || ""}
                    used={
                      new Set(
                        queue
                          .map((other, j) => (j !== i && other.type === "Matching" ? answers[j] : null))
                          .filter(Boolean),
                      )
                    }
                    onPick={(v) =>
                      setAnswers((all) => {
                        const next = { ...all, [i]: v };
                        // Each answer matches one question: picking one that is
                        // already used moves it here, unless answers repeat.
                        const needed = queue.filter((other) => other.type === "Matching" && other.correct === v).length;
                        if (v && needed <= 1)
                          queue.forEach((other, j) => {
                            if (j !== i && other.type === "Matching" && next[j] === v) next[j] = "";
                          });
                        return next;
                      })
                    }
                  />
                ) : (
                  <div className="answer-grid">
                    {(q.type === "True / false"
                      ? ["true", "false"]
                      : q.choices
                    ).map((v) => (
                      <button
                        className={
                          "answer " + (answers[i] === v ? "selected" : "")
                        }
                        key={v}
                        onClick={() => setAnswers({ ...answers, [i]: v })}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ))}
            {queue.length > 0 && (
              <Button kind="primary" disabled={checking} onClick={submit}>
                {checking ? "Grading…" : "Submit test"}
              </Button>
            )}
          </>
        ) : checkpoint ? (
          <section className="round-checkpoint panel">
            <div className="checkpoint-hero">
              <MasteryRing value={masteredCount} total={set.cards.length} />
              <div>
                <p className="eyebrow">Round {roundNumber} complete</p>
                <h1>{masteredCount === set.cards.length ? "Set mastered!" : ["Great round!", "You’re making progress!", "Keep up the momentum!"][roundNumber % 3]}</h1>
                <p className="checkpoint-copy">You’ve mastered {masteredCount} of {set.cards.length} terms. {stats.total ? Math.round((stats.correct / stats.total) * 100) + "% correct this round." : ""}</p>
              </div>
            </div>
            <div className="round-summary-list">
              {roundCards.map((card, index) => {
                const level = masteryOf(card);
                return (
                  <div className="round-summary-item" key={card.id} style={{ "--i": index }}>
                    <span className={`mastery-status level-${level}`}>
                      {level === 2 ? <Icon name="check" size={16} /> : level === 1 ? "•" : <Icon name="close" size={14} />}
                    </span>
                    <span>{card.term}</span>
                    <small>{level === 2 ? "Mastered" : level === 1 ? "Familiar" : "Still learning"}</small>
                  </div>
                );
              })}
            </div>
            <div className="checkpoint-actions">
              <span>Press Enter or Space to continue</span>
              <Button kind="primary" onClick={continueRound}>
                {masteredCount === set.cards.length ? "Finish set" : "Continue"}
              </Button>
            </div>
          </section>
        ) : (
          current && (
            <>
              <div className="learn-round-meter">
                <span>Round {roundNumber}</span>
                <span>{roundIds.length - pendingIds.length} of {roundIds.length} mastered</span>
              </div>
              <div className="round-segments" aria-hidden="true">
                {roundIds.map((id) => {
                  const card = set.cards.find((c) => c.id === id);
                  const level = card ? masteryOf(card) : 0;
                  return <i key={id} className={"level-" + level} />;
                })}
              </div>
              <section
                key={pos + ":" + current.card.id + ":" + current.type}
                className={
                  "question panel q-enter" +
                  (feedback ? (feedback.right ? " is-right" : " is-wrong") : "")
                }
              >
                <div className="row">
                  <span className="eyebrow">
                    {current.type === "Spell"
                      ? "Listen and spell"
                      : current.reverse
                        ? "Term"
                        : "Definition"}
                  </span>
                  <Tool
                    icon="volume"
                    label="Read prompt aloud"
                    onClick={() => audio(current)}
                  />
                </div>
                <p className="question-prompt">
                  {current.type === "Spell"
                    ? "Type the word you hear."
                    : current.prompt}
                </p>
                {contextFor(current) && (
                  <p className="question-ctx">
                    <Icon name="spark" size={15} />
                    {contextFor(current).pending ? (
                      <SentenceSkeleton />
                    ) : (
                      <Context text={contextFor(current).before} blank={contextFor(current).blank} />
                    )}
                  </p>
                )}
                {current.image && (
                  <img
                    className="study-image"
                    src={current.image}
                    alt="Question"
                  />
                )}
                <div className="learn-interaction">
                <p
                  className={
                    "eyebrow " +
                    (feedback
                      ? feedback.right
                        ? "good-text"
                        : "bad-text"
                      : "")
                  }
                >
                  {feedback
                    ? feedback.right
                      ? feedback.overridden ? "Marked as mastered" : praise[stats.total % praise.length]
                      : encourage[stats.total % encourage.length]
                    : current.type === "Multiple choice"
                      ? "Choose an answer"
                      : "Type your answer"}
                </p>
                {current.type === "Multiple choice" ? (
                  <div className="answer-grid">
                    {current.choices.map((v, i) => (
                      <button
                        className={
                          "answer " +
                          (feedback
                            ? v === current.correct
                              ? "correct"
                              : v === feedback.v
                                ? "incorrect"
                                : "dim"
                            : "")
                        }
                        key={v}
                        disabled={!!feedback && v !== current.correct}
                        onClick={() => (feedback ? next() : choose(v))}
                      >
                        <span>
                          {feedback && v === current.correct ? (
                            <Icon name="check" />
                          ) : feedback && v === feedback.v ? (
                            <Icon name="close" />
                          ) : (
                            i + 1
                          )}
                        </span>
                        {v}
                      </button>
                    ))}
                  </div>
                ) : (
                  <form
                    className="written-answer"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!feedback) choose(input);
                    }}
                  >
                    <input
                      aria-label="Your answer"
                      value={input}
                      onChange={(e) => write(e.target.value)}
                      disabled={!!feedback}
                      autoComplete="off"
                      autoFocus
                      className={
                        "answer-input" +
                        (feedback ? (feedback.right ? " correct" : " incorrect") : "")
                      }
                      placeholder="Type your answer"
                    />
                    <Button
                      kind="primary"
                      disabled={checking || !input.trim() || !!feedback}
                    >
                      {checking ? "Checking…" : "Check"}
                    </Button>
                  </form>
                )}
                {feedback?.right && !feedback.overridden && ["flexible", "meaning"].includes(feedback.how) && (
                  <AutocorrectNote
                    how={feedback.how}
                    typed={feedback.v}
                    answer={correctedTo(current, feedback.v)}
                    onReject={rejectAnswer}
                  />
                )}
                {feedback?.right && feedback.how === "part" && (
                  <OtherAnswers parts={otherParts(current, feedback.v)} />
                )}
                {feedback && !feedback.right && current.type === "Written" && (
                  <div className="written-feedback" role="status">
                    <p>You said: <strong>{feedback.v || "Don’t know"}</strong></p>
                    <p>Correct answer: <strong>{current.correct}</strong></p>
                    {feedback.rejected ? (
                      <p>Thanks for being honest. We’ll ask this one again.</p>
                    ) : (
                      <button className="override-link" onClick={overrideAnswer}>
                        Override: I was right
                      </button>
                    )}
                  </div>
                )}
                {feedback && !feedback.right && current.type === "Multiple choice" && (
                  <p className="correct-reveal">Correct answer: <strong>{current.correct}</strong></p>
                )}
                {feedback && sentences.of(current.card) && current.type !== "Spell" && (
                  <button
                    className="answer-ctx"
                    title="Play example sentence"
                    onClick={() => {
                      const t = plain(sentences.of(current.card).sentence);
                      speak(t, { lang: sideLanguage(set, "term", t) });
                    }}
                  >
                    <Icon name="volume" size={16} />
                    <Context text={sentences.of(current.card).sentence} />
                    <Context className="muted" text={sentences.of(current.card).translation} />
                  </button>
                )}
                {feedback && current.card.notes && <CardNote text={current.card.notes} />}
                {feedback && !feedback.right && ai.chat && pref("explain") && (
                  <Explanation
                    state={explained["learn:" + pos]}
                    onAsk={() => explain("learn:" + pos, current, feedback.v)}
                  />
                )}
                <div className="learn-controls">
                  {current.type === "Written" && !feedback && (
                    <Button kind="text" onClick={() => choose("")}>
                      Don’t know?
                    </Button>
                  )}
                  {feedback && !feedback.right && (
                    <Button kind="primary" onClick={next}>Continue</Button>
                  )}
                </div>
                </div>
              </section>
            </>
          )
        )}
      </main>
      {feedback?.right && !done && !options && !checkpoint && (
        <footer className="continue">
          <span>Press Enter or Space to continue</span>
          <Button kind="primary" onClick={next}>
            Continue
          </Button>
        </footer>
      )}
      {options && (
        <Modal
          title={isTest ? "Set up your test" : "Learning options"}
          close={() => {
            if (!queue.length) go("/set/" + set.id);
            else {
              settings(activeOptions.current);
              showOptions(false);
            }
          }}
        >
          <p>
            {set.title} · {set.cards.length} terms
          </p>
          <div className="stack">
            {!isTest && (
              <>
                <p className="muted">Learn adapts each term from recognition to recall in seven-term rounds.</p>
                <label className="form-label">
                  Answer side
                  <select
                    value={opts.reverse ? "term" : "definition"}
                    onChange={(e) => setOpt("reverse", e.target.value === "term")}
                  >
                    <option value="definition">Show definition, answer with term</option>
                    <option value="term">Show term, answer with definition</option>
                  </select>
                </label>
                <div className="type-toggles">
                  <span className="form-label">Question types</span>
                  {["Multiple choice", "Written"].map((type) => (
                    <label className="check-label" key={type}>
                      <input
                        type="checkbox"
                        checked={opts.types.includes(type)}
                        onChange={(e) => setOpt("types", e.target.checked
                          ? [...opts.types, type]
                          : opts.types.filter((item) => item !== type))}
                      />
                      {type}
                    </label>
                  ))}
                </div>
              </>
            )}
            {isTest && (
              <>
                <div className="split">
                  <label className="form-label">
                    Questions
                    <input
                      type="number"
                      min="1"
                      max={set.cards.length}
                      value={opts.count}
                      onChange={(e) => setOpt("count", e.target.value)}
                    />
                  </label>
                  <label className="form-label">
                    Timer in minutes
                    <input
                      type="number"
                      min="0"
                      max="600"
                      value={opts.minutes}
                      onChange={(e) =>
                        setOpt(
                          "minutes",
                          Math.max(0, Math.min(600, +e.target.value)),
                        )
                      }
                    />
                  </label>
                </div>
                {types.map((t) => (
                  <label className="check-label" key={t}>
                    <input
                      type="checkbox"
                      checked={opts.types.includes(t)}
                      onChange={(e) =>
                        setOpt(
                          "types",
                          e.target.checked
                            ? [...opts.types, t]
                            : opts.types.filter((x) => x !== t),
                        )
                      }
                    />
                    {t}
                  </label>
                ))}
              </>
            )}
            {[
              ["reverse", "Answer with definitions"],
              ...(isTest ? [["stars", "Only starred terms"]] : []),
              ["flex", "Flexible spelling and accents"],
              ["smart", ai.chat ? "Smart grading: accept typed answers with the same meaning (AI)" : "Smart grading (AI model offline)"],
              ...(!isTest
                ? [
                    ["shuffle", "Shuffle terms"],
                    ["sound", "Play sound effects"],
                  ]
                : []),
            ].map(([k, label]) => (
              <label className="check-label" key={k}>
                <input
                  type="checkbox"
                  checked={!!opts[k]}
                  onChange={(e) => setOpt(k, e.target.checked)}
                />
                {label}
              </label>
            ))}
            {!isTest && (
              <label className="check-label">
                <input type="checkbox" checked={readAloud} onChange={(e) => toggleReadAloud(e.target.checked)} />
                Read each question aloud
              </label>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <Button kind="primary" onClick={() => start()}>
              {isTest ? "Start test" : "Start learning"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// A typed answer we accepted without an exact match says so, and lets the
// learner be honest and count it wrong.
// The comma-separated answers the learner didn't type.
function otherParts(q, v) {
  if (!q) return [];
  const typed = answerParts(v);
  return answerParts(q.correct).filter((p) => !typed.some((t) => grade(t, p, true)));
}
function OtherAnswers({ parts }) {
  if (!parts.length) return null;
  return (
    <div className="autocorrect-note other-answers" role="status">
      <Icon name="check" size={16} />
      <p>
        Also correct:{" "}
        {parts.map((p, i) => (
          <React.Fragment key={p}>
            {i > 0 && ", "}
            <strong>{p}</strong>
          </React.Fragment>
        ))}
      </p>
    </div>
  );
}
function AutocorrectNote({ how, typed, answer, onReject }) {
  return (
    <div className="autocorrect-note" role="status">
      <Icon name={how === "meaning" ? "spark" : "check"} size={16} />
      <p>
        {how === "meaning" ? (
          <>
            Accepted <strong>“{typed}”</strong> because it means the same as <strong>“{answer}”</strong>.
          </>
        ) : (
          <>
            Autocorrected <strong>“{typed}”</strong> to <strong>“{answer}”</strong>.
          </>
        )}
      </p>
      <button type="button" className="override-link" onClick={onReject}>
        No, I got it wrong
      </button>
    </div>
  );
}

// Test matching: the shared answer bank as chips. Answers used on another
// matching question are dimmed; the chosen one is highlighted.
function MatchBank({ label, bank, value, used, onPick }) {
  return (
    <div className="match-pick">
      <p className="match-hint">{value ? "Matched. Pick another answer to change it." : "Choose the matching answer."}</p>
      <div className="match-bank" role="group" aria-label={label}>
        {bank.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={value === s}
            className={"match-chip" + (value === s ? " on" : used.has(s) ? " used" : "")}
            title={used.has(s) && value !== s ? "Used on another question. Pick it to move it here." : undefined}
            onClick={() => onPick(value === s ? "" : s)}
          >
            {value === s && <Icon name="check" size={15} />}
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

// "Explain this" for a missed question: asks the AI model why the answer is
// right and shows the reply inline.
function Explanation({ state, onAsk }) {
  if (!state)
    return (
      <button className="explain-btn" onClick={onAsk}>
        <span className="ai-badge">
          <Icon name="spark" size={13} />
        </span>
        Explain this
      </button>
    );
  if (state.busy)
    return (
      <div className="explain-box loading" role="status" aria-label="Writing an explanation">
        <span className="ai-badge">
          <Icon name="spark" size={13} />
        </span>
        <span className="skeleton-lines">
          <i />
          <i />
          <i />
        </span>
      </div>
    );
  return (
    <div className={"explain-box" + (state.failed ? " failed" : "")} role="status">
      <span className="ai-badge">
        <Icon name="spark" size={13} />
      </span>
      <p>{state.text}</p>
    </div>
  );
}
// Circular mastery meter that animates from empty to the current value.
function MasteryRing({ value, total }) {
  const r = 34,
    c = 2 * Math.PI * r,
    share = total ? value / total : 0;
  return (
    <div className="mastery-ring" role="img" aria-label={value + " of " + total + " mastered"}>
      <svg viewBox="0 0 80 80" width="88" height="88">
        <circle cx="40" cy="40" r={r} className="ring-bg" />
        <circle
          cx="40"
          cy="40"
          r={r}
          className="ring-fg"
          style={{ "--c": c, "--off": c * (1 - share) }}
          strokeDasharray={c}
        />
      </svg>
      <b>{Math.round(share * 100)}%</b>
    </div>
  );
}
